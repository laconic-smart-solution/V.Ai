// The desktop half of the menu button at the top left of the app: windows, editing and quitting.
import { app, BrowserWindow, dialog, type WebContents } from 'electron';
import { routeOf, pathInFolder } from './appMenuPaths';

export interface AppMenuState {
  canReopenWindow: boolean;
  windows: Array<{ id: number; main: boolean; current: boolean; route: string }>;
}

export interface AppMenuHost {
  mainWindow: () => BrowserWindow | null;
  openWindow: (route: string) => void;
  changeServer: () => void;
}

const REOPEN_LIMIT = 10;
const children = new Set<BrowserWindow>();
const closedRoutes: string[] = [];

/** Remembers an extra window, so the menu can list it and reopen it after it is closed. */
export function trackWindow(child: BrowserWindow): void {
  let route = '/';
  children.add(child);
  child.on('close', () => {
    route = routeOf(child.webContents.getURL());
  });
  child.on('closed', () => {
    children.delete(child);
    closedRoutes.push(route);
    if (closedRoutes.length > REOPEN_LIMIT) closedRoutes.shift();
  });
}

export function appMenuState(sender: WebContents, host: AppMenuHost): AppMenuState {
  const main = host.mainWindow();
  return {
    canReopenWindow: closedRoutes.length > 0,
    windows: [...(main ? [main] : []), ...children].map((win) => ({
      id: win.id,
      main: win === main,
      current: win.webContents === sender,
      route: routeOf(win.webContents.getURL()),
    })),
  };
}

export function runAppMenu(sender: WebContents, host: AppMenuHost, action: unknown, value: unknown): void {
  const win = BrowserWindow.fromWebContents(sender);
  switch (action) {
    case 'undo':
      return sender.undo();
    case 'redo':
      return sender.redo();
    case 'cut':
      return sender.cut();
    case 'copy':
      return sender.copy();
    case 'paste':
      return sender.paste();
    case 'delete':
      return sender.delete();
    case 'selectAll':
      return sender.selectAll();
    case 'reload':
      return sender.reload();
    case 'devTools':
      return sender.toggleDevTools();
    case 'fullScreen':
      return win?.setFullScreen(!win.isFullScreen());
    case 'closeWindow':
      return win?.close();
    case 'quit':
      return app.quit();
    case 'changeServer':
      return host.changeServer();
    case 'reopenWindow': {
      const route = closedRoutes.pop();
      if (route) host.openWindow(route);
      return;
    }
    case 'focusWindow': {
      const main = host.mainWindow();
      const target = [...(main ? [main] : []), ...children].find((item) => item.id === value);
      if (!target) return;
      if (target.isMinimized()) target.restore();
      target.show();
      target.focus();
    }
  }
}

/** Chats only show files from their own folder, so a file picked elsewhere is turned down. */
export async function pickFileInFolder(
  win: BrowserWindow,
  folder: string,
): Promise<{ ok: true; path: string } | { ok: false; canceled?: boolean; outside?: boolean }> {
  const picked = await dialog.showOpenDialog(win, { defaultPath: folder, properties: ['openFile'] });
  if (picked.canceled || !picked.filePaths[0]) return { ok: false, canceled: true };
  const inside = pathInFolder(folder, picked.filePaths[0]);
  return inside ? { ok: true, path: inside } : { ok: false, outside: true };
}
