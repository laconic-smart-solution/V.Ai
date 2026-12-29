import { useQuery, useQueryClient } from '@tanstack/react-query';
import { CalendarClock, ChevronRight, MoreHorizontal, Pause, Pencil, Play, Plus, Trash2 } from 'lucide-react';
import { useEffect, useState } from 'react';
import { Link, Navigate } from 'react-router';
import { ConfirmDialog } from '@/components/shared/ConfirmDialog';
import { Badge, type BadgeProps } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { DEFAULT_MODEL } from '@/features/chat/models';
import { type MessageKey, useI18n } from '@/i18n';
import {
  getDesktop,
  type DesktopBridge,
  type DesktopScheduled,
  type ScheduledTask,
  type ScheduledTaskInput,
  type ScheduledTaskRun,
} from '@/platform/desktop';
import { useSessionEventsStore } from '@/stores/sessionEvents';
import { useUiStore } from '@/stores/ui';
import { TaskDialog } from './TaskDialog';
import { TEMPLATES } from './templates';
import { momentLabel, repeatLabel } from './when';

const RUNS_SHOWN = 5;
const TASKS = ['desktop', 'scheduled'] as const;
const BLANK: ScheduledTaskInput = {
  name: '',
  prompt: '',
  folder: '',
  model: DEFAULT_MODEL,
  permissionMode: 'default',
  repeat: 'daily',
  time: '09:00',
  weekday: 1,
};

const STATUS: Record<ScheduledTaskRun['status'], [MessageKey, BadgeProps['variant']]> = {
  running: ['scheduled.status.running', 'info'],
  done: ['scheduled.status.done', 'success'],
  failed: ['scheduled.status.failed', 'danger'],
  stopped: ['scheduled.status.stopped', 'secondary'],
  skipped: ['scheduled.status.skipped', 'secondary'],
};

function RunRow({ run }: { run: ScheduledTaskRun }) {
  const { t, locale } = useI18n();
  const asks = useSessionEventsStore((s) =>
    Boolean(run.sessionId && Object.keys(s.sessions[run.sessionId]?.pendingApprovals ?? {}).length),
  );
  const [label, variant] =
    run.status === 'running' && asks ? (['scheduled.status.waiting', 'warning'] as const) : STATUS[run.status];
  const content = (
    <>
      <Badge variant={variant}>{t(label)}</Badge>
      <time dateTime={new Date(run.at).toISOString()} className="shrink-0 text-foreground">
        {momentLabel(run.at, locale)}
      </time>
      <span className="min-w-0 flex-1 truncate text-muted-foreground" title={run.error}>
        {run.error}
      </span>
    </>
  );
  const row = 'flex min-h-9 items-center gap-3 rounded-lg px-2 text-xs';
  return run.sessionId ? (
    <Link
      to={`/local/${run.sessionId}`}
      className={`${row} transition-colors hover:bg-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring`}
    >
      {content}
      <span className="sr-only">{t('scheduled.openChat')}</span>
      <ChevronRight className="h-3.5 w-3.5 shrink-0 text-muted-foreground" aria-hidden="true" />
    </Link>
  ) : (
    <div className={row}>{content}</div>
  );
}

function TaskCard({
  task,
  busy,
  onRun,
  onToggle,
  onEdit,
  onDelete,
}: {
  task: ScheduledTask;
  busy: boolean;
  onRun: () => void;
  onToggle: () => void;
  onEdit: () => void;
  onDelete: () => void;
}) {
  const i18n = useI18n();
  const { t, locale } = i18n;
  const running = task.runs.some((run) => run.status === 'running');
  return (
    <li className="rounded-2xl border border-border bg-card p-4">
      <div className="flex items-start gap-3">
        <div className="min-w-0 flex-1">
          <h2 className="truncate text-sm font-medium text-foreground">{task.name}</h2>
          <p className="mt-0.5 text-xs text-muted-foreground">
            {repeatLabel(task, i18n)}
            {!task.enabled
              ? ` · ${t('scheduled.paused')}`
              : task.nextRunAt !== null && ` · ${t('scheduled.next', { time: momentLabel(task.nextRunAt, locale) })}`}
          </p>
          <p className="mt-0.5 truncate font-mono text-[11px] text-muted-foreground" title={task.folder}>
            {task.folder}
          </p>
        </div>
        <Button size="sm" variant="outline" disabled={busy || running} onClick={onRun} className="gap-1.5">
          <Play className="h-3.5 w-3.5" aria-hidden="true" />
          {t('scheduled.runNow')}
        </Button>
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button size="icon" variant="ghost" className="h-8 w-8" aria-label={t('scheduled.more', { name: task.name })}>
              <MoreHorizontal className="h-4 w-4" aria-hidden="true" />
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end">
            <DropdownMenuItem onSelect={onEdit}>
              <Pencil className="h-4 w-4" aria-hidden="true" />
              {t('scheduled.edit')}
            </DropdownMenuItem>
            {task.repeat !== 'manual' && (
              <DropdownMenuItem onSelect={onToggle}>
                {task.enabled ? (
                  <Pause className="h-4 w-4" aria-hidden="true" />
                ) : (
                  <Play className="h-4 w-4" aria-hidden="true" />
                )}
                {t(task.enabled ? 'scheduled.pause' : 'scheduled.resume')}
              </DropdownMenuItem>
            )}
            <DropdownMenuItem onSelect={onDelete} className="text-destructive">
              <Trash2 className="h-4 w-4" aria-hidden="true" />
              {t('scheduled.delete')}
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </div>
      {task.runs.length > 0 && (
        <div className="mt-3 border-t border-border pt-2">
          {task.runs.slice(0, RUNS_SHOWN).map((run) => (
            <RunRow key={run.id} run={run} />
          ))}
        </div>
      )}
    </li>
  );
}

/** Tasks only run while the app is open, so the page offers to open it with the computer. */
function StartupNote({ desktop }: { desktop: DesktopBridge }) {
  const { t } = useI18n();
  const queryClient = useQueryClient();
  const key = ['desktop', 'settings'];
  const settings = useQuery({
    queryKey: key,
    enabled: Boolean(desktop.settings),
    queryFn: () => desktop.settings!.get(),
  });
  return (
    <p className="mt-2 text-xs text-muted-foreground">
      {t('scheduled.onlyOpen')}
      {settings.data?.runOnStartup === false && (
        <>
          {' '}
          <button
            type="button"
            className="cursor-pointer font-medium text-foreground underline underline-offset-2"
            onClick={() =>
              void desktop.settings!.set({ runOnStartup: true }).then((next) => queryClient.setQueryData(key, next))
            }
          >
            {t('scheduled.openAtStart')}
          </button>
        </>
      )}
    </p>
  );
}

function Tasks({ desktop, scheduled }: { desktop: DesktopBridge; scheduled: DesktopScheduled }) {
  const { t } = useI18n();
  const queryClient = useQueryClient();
  const addToast = useUiStore((s) => s.addToast);
  const [form, setForm] = useState<{ id: string | null; start: ScheduledTaskInput } | null>(null);
  const [deleting, setDeleting] = useState<ScheduledTask | null>(null);
  const [busy, setBusy] = useState<string | null>(null);

  const list = useQuery({
    queryKey: TASKS,
    queryFn: async () => {
      const result = await scheduled.list();
      if (!result.ok) throw new Error(result.error);
      return result.tasks;
    },
  });
  useEffect(
    () =>
      scheduled.onChange(() => {
        void queryClient.invalidateQueries({ queryKey: TASKS });
        void queryClient.invalidateQueries({ queryKey: ['sessions'] });
      }),
    [scheduled, queryClient],
  );

  const act = async (id: string, action: () => Promise<{ ok: true } | { ok: false; error: string }>) => {
    setBusy(id);
    const result = await action().catch(() => ({ ok: false as const, error: t('scheduled.failed') }));
    setBusy(null);
    if (!result.ok) addToast({ title: t('scheduled.failed'), description: result.error, variant: 'error' });
  };

  const tasks = list.data ?? [];
  // A new task starts in the folder used last.
  const create = (patch: Partial<ScheduledTaskInput> = {}) =>
    setForm({ id: null, start: { ...BLANK, folder: tasks.at(-1)?.folder ?? '', ...patch } });

  return (
    <div className="mx-auto w-full max-w-3xl px-6 py-10">
      <div className="flex items-center justify-between gap-4">
        <h1 className="text-2xl font-medium tracking-tight text-foreground">{t('nav.scheduled')}</h1>
        <Button onClick={() => create()} className="gap-1.5">
          <Plus className="h-4 w-4" aria-hidden="true" />
          {t('scheduled.new')}
        </Button>
      </div>
      <StartupNote desktop={desktop} />

      {list.error ? (
        <div role="alert" className="mt-10 text-center text-sm text-muted-foreground">
          <p>{list.error.message}</p>
          <Button variant="outline" size="sm" className="mt-3" onClick={() => void list.refetch()}>
            {t('scheduled.retry')}
          </Button>
        </div>
      ) : (
        <>
          {tasks.length > 0 && (
            <ul className="mt-6 space-y-3">
              {tasks.map((task) => (
                <TaskCard
                  key={task.id}
                  task={task}
                  busy={busy === task.id}
                  onRun={() => void act(task.id, () => scheduled.run(task.id))}
                  onToggle={() => void act(task.id, () => scheduled.setEnabled(task.id, !task.enabled))}
                  onEdit={() => {
                    const { name, prompt, folder, model, permissionMode, repeat, time, weekday } = task;
                    setForm({ id: task.id, start: { name, prompt, folder, model, permissionMode, repeat, time, weekday } });
                  }}
                  onDelete={() => setDeleting(task)}
                />
              ))}
            </ul>
          )}
          {list.data?.length === 0 && (
            <div className="mt-16 text-center">
              <CalendarClock className="mx-auto h-9 w-9 text-muted-foreground" strokeWidth={1.5} aria-hidden="true" />
              <h2 className="mt-4 text-sm font-medium text-foreground">{t('scheduled.emptyTitle')}</h2>
              <p className="mt-1 text-sm text-muted-foreground">{t('scheduled.emptyBody')}</p>
            </div>
          )}
          {list.data && (
            <div className="mx-auto mt-10 grid max-w-xl gap-2 sm:grid-cols-2">
              {TEMPLATES.map((template) => (
                <button
                  key={template.name}
                  type="button"
                  onClick={() =>
                    create({
                      name: t(template.name),
                      prompt: t(template.prompt),
                      repeat: template.repeat,
                      weekday: template.weekday,
                    })
                  }
                  className="flex cursor-pointer items-center gap-3 rounded-xl p-2 text-left transition-colors hover:bg-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-border bg-card">
                    <template.icon className="h-4 w-4 text-foreground" aria-hidden="true" />
                  </span>
                  <span className="min-w-0">
                    <span className="block text-[13px] text-foreground">{t(template.name)}</span>
                    <span className="block text-xs text-muted-foreground">{t(template.when)}</span>
                  </span>
                </button>
              ))}
            </div>
          )}
        </>
      )}

      {form && (
        <TaskDialog
          start={form.start}
          editing={form.id !== null}
          desktop={desktop}
          onClose={() => setForm(null)}
          onSave={async (task) => {
            const result = await scheduled.save(form.id, task);
            if (!result.ok) return result.error;
            setForm(null);
            return null;
          }}
        />
      )}
      <ConfirmDialog
        open={deleting !== null}
        onOpenChange={(open) => !open && setDeleting(null)}
        title={t('scheduled.deleteTitle', { name: deleting?.name ?? '' })}
        description={t('scheduled.deleteBody')}
        confirmLabel={t('scheduled.delete')}
        cancelLabel={t('scheduled.cancel')}
        destructive
        onConfirm={async () => {
          const task = deleting;
          setDeleting(null);
          if (task) await act(task.id, () => scheduled.remove(task.id));
        }}
      />
    </div>
  );
}

export function ScheduledPage() {
  const desktop = getDesktop();
  if (!desktop?.scheduled) return <Navigate to="/" replace />;
  return <Tasks desktop={desktop} scheduled={desktop.scheduled} />;
}
