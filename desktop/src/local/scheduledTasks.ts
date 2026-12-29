// Connects the task scheduler to the app: its file, the signed-in account, chats and notifications.
import { app, BrowserWindow, ipcMain, Notification, type IpcMainInvokeEvent } from 'electron';
import fs from 'node:fs';
import path from 'node:path';
import { AccessError } from '../pc/paths';
import { checkProjectFolder, currentAccount, startScheduledChat } from './manager';
import { TaskScheduler } from './scheduler';

const TICK_MS = 30_000;
const file = () => path.join(app.getPath('userData'), 'scheduled-tasks.json');

function load(): unknown {
  try {
    return JSON.parse(fs.readFileSync(file(), 'utf8'));
  } catch {
    return [];
  }
}

export function startScheduledTasks(options: {
  window: () => BrowserWindow | null;
  fromApp: (event: IpcMainInvokeEvent) => boolean;
  canStart: () => boolean;
  openChat: (sessionId: string) => void;
}): void {
  const scheduler = new TaskScheduler({
    load,
    save: (tasks) => {
      fs.writeFileSync(`${file()}.new`, JSON.stringify(tasks, null, 2), { mode: 0o600 });
      fs.renameSync(`${file()}.new`, file());
    },
    account: currentAccount,
    canStart: options.canStart,
    start: (task, onEnd) => startScheduledChat(options.window(), task, onEnd),
    finished: (task, run) => {
      if (run.status === 'stopped' || BrowserWindow.getFocusedWindow() || !Notification.isSupported()) return;
      const note = new Notification({
        title: task.name,
        body: run.status === 'done' ? 'Finished. Click to see the result.' : (run.error ?? 'The task did not finish.'),
      });
      const { sessionId } = run;
      if (sessionId) note.on('click', () => options.openChat(sessionId));
      note.show();
    },
    changed: () => {
      for (const win of BrowserWindow.getAllWindows()) win.webContents.send('desktop:scheduled-changed');
    },
    now: Date.now,
  });

  const handle = (name: string, run: (...args: unknown[]) => unknown) =>
    ipcMain.handle(`desktop:scheduled-${name}`, (event, ...args: unknown[]) =>
      options.fromApp(event) ? run(...args) : { ok: false, error: 'Not allowed' },
    );
  handle('list', () => scheduler.list());
  handle('save', (id, value) => {
    const task = value as { folder?: unknown } | null;
    if (typeof task?.folder !== 'string') return { ok: false, error: 'Choose a folder.' };
    try {
      return scheduler.save(id, { ...task, folder: checkProjectFolder(task.folder) });
    } catch (err) {
      return { ok: false, error: err instanceof AccessError ? err.message : 'This folder cannot be used.' };
    }
  });
  handle('enable', (id, enabled) => scheduler.setEnabled(id, enabled === true));
  handle('remove', (id) => scheduler.remove(id));
  handle('run', (id) => scheduler.runNow(id));

  const tick = () => void scheduler.tick().catch((err) => console.error('scheduled tasks:', err));
  setInterval(tick, TICK_MS);
  setTimeout(tick, 5_000);
}
