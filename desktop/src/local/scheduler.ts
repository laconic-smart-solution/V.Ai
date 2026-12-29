// Runs saved tasks when they are due. Each run is a normal chat on this computer.
// Electron-free: the app hands in storage, the signed-in account and the way to start a chat.
import crypto from 'node:crypto';
import { nextRun, readTaskInput, type TaskInput } from './schedule';

/** "running" also covers a run that waits for an answer from the person. */
export type RunStatus = 'running' | 'done' | 'failed' | 'stopped' | 'skipped';

export interface TaskRun {
  id: string;
  at: number;
  status: RunStatus;
  sessionId?: string;
  error?: string;
}

export interface ScheduledTask extends TaskInput {
  id: string;
  /** The account that made it. Nobody else who signs in on this computer sees or runs it. */
  owner: string;
  enabled: boolean;
  nextRunAt: number | null;
  runs: TaskRun[];
}

export type StartResult = { ok: true; sessionId: string } | { ok: false; error: string };

export interface SchedulerHost {
  load: () => unknown;
  save: (tasks: ScheduledTask[]) => void;
  /** Who is signed in, or null when that is unknown (signed out, or no connection). */
  account: () => Promise<string | null>;
  /** False while the app cannot start work, such as during an update. */
  canStart: () => boolean;
  start: (task: ScheduledTask, onEnd: (status: 'done' | 'failed' | 'stopped') => void) => Promise<StartResult>;
  finished: (task: ScheduledTask, run: TaskRun) => void;
  changed: () => void;
  now: () => number;
}

export const MAX_TASKS = 50;
const KEPT_RUNS = 20;
/** A run missed while the app was closed is made up for once, unless it is older than this. */
const CATCH_UP_MS = 7 * 24 * 3_600_000;

type Failure = { ok: false; error: string };
type Result = { ok: true } | Failure;
const NOT_FOUND: Failure = { ok: false, error: 'This task no longer exists.' };
const NO_ACCOUNT: Failure = { ok: false, error: 'Could not reach the server. Check your connection and try again.' };

function readTasks(value: unknown): ScheduledTask[] {
  if (!Array.isArray(value)) return [];
  return value.flatMap((raw: Partial<ScheduledTask> | null) => {
    const input = readTaskInput(raw);
    if (!input || typeof raw?.id !== 'string' || typeof raw.owner !== 'string') return [];
    const runs = (Array.isArray(raw.runs) ? raw.runs : []).filter((run) => run && typeof run.at === 'number');
    return [{
      ...input,
      id: raw.id,
      owner: raw.owner,
      enabled: raw.enabled === true,
      nextRunAt: typeof raw.nextRunAt === 'number' ? raw.nextRunAt : null,
      // The app closed in the middle of these.
      runs: runs.map((run) => (run.status === 'running' ? { ...run, status: 'stopped' as const } : run)),
    }];
  });
}

export class TaskScheduler {
  private tasks: ScheduledTask[];
  private ticking = false;

  constructor(private readonly host: SchedulerHost) {
    this.tasks = readTasks(host.load());
  }

  private changed(): void {
    this.host.save(this.tasks);
    this.host.changed();
  }

  private find(id: unknown, owner: string): ScheduledTask | undefined {
    return this.tasks.find((task) => task.id === id && task.owner === owner);
  }

  async list(): Promise<{ ok: true; tasks: ScheduledTask[] } | Failure> {
    const owner = await this.host.account();
    return owner ? { ok: true, tasks: this.tasks.filter((task) => task.owner === owner) } : NO_ACCOUNT;
  }

  async save(id: unknown, value: unknown): Promise<Result> {
    const input = readTaskInput(value);
    if (!input) return { ok: false, error: 'Fill in the name, the instructions and the folder.' };
    const owner = await this.host.account();
    if (!owner) return NO_ACCOUNT;
    const next = nextRun(input, this.host.now());
    if (id === null || id === undefined) {
      if (this.tasks.filter((task) => task.owner === owner).length >= MAX_TASKS) {
        return { ok: false, error: `You can keep up to ${MAX_TASKS} tasks. Delete one first.` };
      }
      this.tasks.push({ ...input, id: crypto.randomUUID(), owner, enabled: true, nextRunAt: next, runs: [] });
    } else {
      const task = this.find(id, owner);
      if (!task) return NOT_FOUND;
      Object.assign(task, input, { nextRunAt: task.enabled ? next : null });
    }
    this.changed();
    return { ok: true };
  }

  async setEnabled(id: unknown, enabled: boolean): Promise<Result> {
    const owner = await this.host.account();
    if (!owner) return NO_ACCOUNT;
    const task = this.find(id, owner);
    if (!task) return NOT_FOUND;
    task.enabled = enabled;
    task.nextRunAt = enabled ? nextRun(task, this.host.now()) : null;
    this.changed();
    return { ok: true };
  }

  /** The chats of earlier runs stay. */
  async remove(id: unknown): Promise<Result> {
    const owner = await this.host.account();
    if (!owner) return NO_ACCOUNT;
    const task = this.find(id, owner);
    if (!task) return NOT_FOUND;
    this.tasks = this.tasks.filter((other) => other !== task);
    this.changed();
    return { ok: true };
  }

  async runNow(id: unknown): Promise<StartResult> {
    const owner = await this.host.account();
    if (!owner) return NO_ACCOUNT;
    const task = this.find(id, owner);
    if (!task) return NOT_FOUND;
    if (!this.host.canStart()) return { ok: false, error: 'Restarting to install an update.' };
    if (task.runs.some((run) => run.status === 'running')) {
      return { ok: false, error: 'This task is still running.' };
    }
    const run = await this.launch(task);
    return run.sessionId ? { ok: true, sessionId: run.sessionId } : { ok: false, error: run.error ?? 'Could not start.' };
  }

  /** Starts what is due. Called often; the clock decides, so sleep and restarts need no special care. */
  async tick(): Promise<void> {
    const due = (task: ScheduledTask) =>
      task.enabled && task.nextRunAt !== null && task.nextRunAt <= this.host.now();
    if (this.ticking || !this.host.canStart() || !this.tasks.some(due)) return;
    this.ticking = true;
    try {
      // Offline or signed out: the tasks stay due and are tried again at the next tick.
      const owner = await this.host.account();
      if (!owner) return;
      for (const task of this.tasks.filter((other) => other.owner === owner)) {
        if (!due(task)) continue;
        const late = this.host.now() - task.nextRunAt!;
        // Saved before the run starts, so a crash cannot make it start again and again.
        task.nextRunAt = nextRun(task, this.host.now());
        if (late > CATCH_UP_MS) {
          this.changed();
        } else if (task.runs.some((run) => run.status === 'running')) {
          this.record(task, { status: 'skipped', error: 'The run before it was still going.' });
        } else {
          await this.launch(task);
        }
      }
    } finally {
      this.ticking = false;
    }
  }

  private record(task: ScheduledTask, run: Pick<TaskRun, 'status' | 'error'>): TaskRun {
    const added: TaskRun = { id: crypto.randomUUID(), at: this.host.now(), ...run };
    task.runs = [added, ...task.runs].slice(0, KEPT_RUNS);
    this.changed();
    return added;
  }

  private async launch(task: ScheduledTask): Promise<TaskRun> {
    const run = this.record(task, { status: 'running' });
    const end = (status: RunStatus, error?: string) => {
      if (run.status !== 'running') return;
      run.status = status;
      if (error) run.error = error;
      this.changed();
      this.host.finished(task, run);
    };
    try {
      const started = await this.host.start({ ...task }, end);
      if (started.ok) {
        run.sessionId = started.sessionId;
        this.changed();
      } else {
        end('failed', started.error);
      }
    } catch (err) {
      end('failed', err instanceof Error ? err.message : 'Could not start.');
    }
    return run;
  }
}
