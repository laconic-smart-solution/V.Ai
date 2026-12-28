import { useQueryClient } from '@tanstack/react-query';
import { ChevronRight, Menu } from 'lucide-react';
import { useEffect, useEffectEvent, useRef, useState } from 'react';
import { useLocation, useNavigate } from 'react-router';
import { queryKeys } from '@/api/queryKeys';
import type { SessionOut } from '@/api/types';
import { useAuth } from '@/auth/AuthProvider';
import {
  DropdownMenu,
  DropdownMenuCheckboxItem,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuSub,
  DropdownMenuSubContent,
  DropdownMenuSubTrigger,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { ProjectFormDialog } from '@/features/projects/ProjectFormDialog';
import { TOOL_KEYS, type ToolId } from '@/features/projects/tools';
import { type MessageKey, useI18n } from '@/i18n';
import { installationGuideUrl, openExternalLink } from '@/lib/externalLinks';
import { recentSessions, sessionHref, sidebarOrder } from '@/lib/sessionList';
import { THIS_DEVICE } from '@/platform/thisDevice';
import { loadSessionPrefs } from '@/lib/sessionPrefs';
import { cn } from '@/lib/utils';
import type { DesktopBridge, DesktopMenuAction, DesktopMenuState } from '@/platform/desktop';
import { usePanelStore } from '@/stores/panel';
import { useSessionEventsStore } from '@/stores/sessionEvents';
import { useSettingsStore } from '@/stores/settings';
import { useUiStore, type WorkspaceMode } from '@/stores/ui';
import { useFindStore } from './find';
import { FindBar } from './FindBar';
import { NewSectionDialog } from './NewSectionDialog';
import { ShortcutsDialog } from './ShortcutsDialog';
import { isMac, keysLabel, matchesKeys } from './shortcuts';

export interface MenuItem {
  id: string;
  label: string;
  keys?: string;
  /** Only shown: the keys already work without the menu, such as Ctrl+C. */
  hint?: string;
  checked?: boolean;
  disabled?: boolean;
  /** Keys that the code editor uses for itself. */
  leaveToEditor?: boolean;
  /** Keys that also work while a dialog is open. */
  always?: boolean;
  run?: () => void;
  items?: MenuEntry[];
}
type MenuEntry = MenuItem | null | false;
export interface MenuGroup {
  label: string;
  items: MenuEntry[];
}

const ZOOM_STEPS = [80, 90, 100, 110, 125, 150];
const PANELS: { tool: ToolId; label: MessageKey; keys?: string }[] = [
  { tool: 'changes', label: 'menu.changes' },
  { tool: 'preview', label: 'menu.browser', keys: 'Mod+Shift+KeyB' },
  { tool: 'files', label: 'menu.files' },
  { tool: 'terminal', label: 'menu.terminal' },
];
const EDITOR_KEYS: Partial<Record<DesktopMenuAction, KeyboardEventInit & { keyCode: number }>> = {
  undo: { key: 'z', code: 'KeyZ', keyCode: 90 },
  redo: { key: 'y', code: 'KeyY', keyCode: 89 },
  selectAll: { key: 'a', code: 'KeyA', keyCode: 65 },
};
const NO_STATE: DesktopMenuState = { canReopenWindow: false, windows: [] };

/** Chats closed with Close Session in this window, newest last. */
const closedPaths: string[] = [];

export function flattenMenu(entries: MenuEntry[]): MenuItem[] {
  return entries.flatMap((entry) => (entry ? (entry.items ? flattenMenu(entry.items) : [entry]) : []));
}

function MenuRow({ item, inset, onPick }: { item: MenuItem; inset: boolean; onPick: (run: () => void) => void }) {
  const keys = item.hint ?? (item.keys && keysLabel(item.keys));
  if (item.items) {
    return (
      <DropdownMenuSub>
        <DropdownMenuSubTrigger className={cn(inset && 'pl-8')}>
          <span className="flex-1">{item.label}</span>
          <ChevronRight className="h-3.5 w-3.5 text-muted-foreground" aria-hidden="true" />
        </DropdownMenuSubTrigger>
        <DropdownMenuSubContent className="min-w-52">
          <MenuRows items={item.items} onPick={onPick} />
        </DropdownMenuSubContent>
      </DropdownMenuSub>
    );
  }
  const body = (
    <>
      <span className="max-w-72 flex-1 truncate">{item.label}</span>
      {keys && <span className="ml-8 text-xs text-muted-foreground">{keys}</span>}
    </>
  );
  const props = { disabled: item.disabled, onSelect: () => item.run && onPick(item.run) };
  return item.checked === undefined ? (
    <DropdownMenuItem {...props} className={cn(inset && 'pl-8')}>
      {body}
    </DropdownMenuItem>
  ) : (
    <DropdownMenuCheckboxItem {...props} checked={item.checked}>
      {body}
    </DropdownMenuCheckboxItem>
  );
}

function MenuRows({ items, onPick }: { items: MenuEntry[]; onPick: (run: () => void) => void }) {
  const inset = items.some((item) => item && item.checked !== undefined);
  return items.map((item, index) => {
    if (item === false) return null;
    if (item === null) return <DropdownMenuSeparator key={`line-${index}`} />;
    return <MenuRow key={item.id} item={item} inset={inset} onPick={onPick} />;
  });
}

interface AppMenuProps {
  desktop: DesktopBridge & { menu: NonNullable<DesktopBridge['menu']> };
  /** Chats run both on the server and on this computer. */
  splitModes: boolean;
  onNewSession: () => void;
  onMode: (mode: WorkspaceMode) => void;
  onOpenSearch: () => void;
  onOpenSettings: (page?: 'general' | 'desktop') => void;
}

/** The menu button at the top left of the desktop app: File, Edit, View, Go, Window and Help. */
export function AppMenu({ desktop, splitModes, onNewSession, onMode, onOpenSearch, onOpenSettings }: AppMenuProps) {
  const { t } = useI18n();
  const { user, can } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const queryClient = useQueryClient();
  const addToast = useUiStore((s) => s.addToast);
  const mode = useUiStore((s) => s.workspaceMode);
  const sidebarCollapsed = useUiStore((s) => s.sidebarCollapsed);
  const toggleSidebar = useUiStore((s) => s.toggleSidebar);
  const dockOpen = useUiStore((s) => s.dock.open);
  const setDockOpen = useUiStore((s) => s.setDockOpen);
  const zoom = useSettingsStore((s) => s.zoom);
  const updateSettings = useSettingsStore((s) => s.update);
  const readPanel = usePanelStore((s) => s.panel);
  const [open, setOpen] = useState(false);
  const [state, setState] = useState(NO_STATE);
  const [shortcutsOpen, setShortcutsOpen] = useState(false);
  const [projectOpen, setProjectOpen] = useState(false);
  const [sectionFor, setSectionFor] = useState<string | null>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const picked = useRef<(() => void) | null>(null);
  // Where the person was typing or what they had selected, given back when the menu closes.
  const lastFocus = useRef<HTMLElement | null>(null);
  const selection = useRef<Range | null>(null);

  const { menu, localAgent } = desktop;
  const here = location.pathname + location.search;
  const sessionId =
    /^\/local\/([^/]+)/.exec(location.pathname)?.[1] ?? new URLSearchParams(location.search).get('session');
  const canCode = can('coding:use');

  const sessions = (): SessionOut[] =>
    queryClient.getQueryData<{ items: SessionOut[] }>(queryKeys.sessions({ limit: 200, offset: 0 }))?.items ?? [];

  const edit = (action: DesktopMenuAction) => () => {
    const key = EDITOR_KEYS[action];
    const target = document.activeElement;
    // The code editor keeps its own history, which only its own keys reach.
    if (key && target?.closest('.monaco-editor')) {
      target.dispatchEvent(
        new KeyboardEvent('keydown', { ...key, ctrlKey: !isMac, metaKey: isMac, bubbles: true, cancelable: true }),
      );
      return;
    }
    menu.run(action);
  };

  const moveSession = (by: 1 | -1, waiting = false) => () => {
    const prefs = loadSessionPrefs(user?.id ?? '');
    const live = useSessionEventsStore.getState().sessions;
    const deviceId = queryClient.getQueryData<{ deviceId: string | null }>(THIS_DEVICE)?.deviceId;
    const list = sidebarOrder(recentSessions(sessions(), prefs, splitModes && mode === 'local', deviceId), prefs);
    const at = list.findIndex((session) => session.id === sessionId);
    for (let i = 1; i <= list.length; i += 1) {
      const from = at < 0 && by < 0 ? 0 : at;
      const next = list[(from + by * i + list.length * 2) % list.length]!;
      if (next.id === sessionId) continue;
      if (waiting && (live[next.id]?.status ?? next.status) !== 'WAITING_FOR_APPROVAL') continue;
      void navigate(sessionHref(next));
      return;
    }
    addToast({ title: t(waiting ? 'menu.noneWaiting' : 'menu.noOtherSession') });
  };

  const openFolder = async () => {
    const result = await localAgent!.pickFolder();
    if (result.ok) {
      onMode('local');
      void navigate('/local', { state: { folder: result.folder } });
    } else if (!result.canceled && result.error) {
      addToast({ title: t('start.folderFailed'), description: result.error, variant: 'error' });
    }
  };

  const closeSession = () => {
    closedPaths.push(here);
    onNewSession();
  };

  const windowLabel = (route: string): string => {
    const id = /^\/local\/([^/?]+)/.exec(route)?.[1] ?? /[?&]session=([^&]+)/.exec(route)?.[1];
    return (id && sessions().find((session) => session.id === id)?.title) || t('menu.otherWindow');
  };

  const build = (): MenuGroup[] => {
    const panel = readPanel?.();
    const guide = installationGuideUrl();
    const local = splitModes && Boolean(localAgent);
    const zoomTo = (next: number | undefined) => () => next && updateSettings({ zoom: next });
    const history = (window as { navigation?: { canGoBack: boolean; canGoForward: boolean } }).navigation;
    const find = useFindStore.getState();
    return [
      {
        label: t('menu.file'),
        items: [
          canCode && { id: 'newSession', label: t('menu.newSession'), keys: 'Mod+KeyN', run: onNewSession },
          { id: 'newWindow', label: t('menu.newWindow'), keys: 'Alt+Mod+Shift+KeyN', run: () => void desktop.openWindow?.('/') },
          null,
          canCode && { id: 'newProject', label: t('menu.newProject'), run: () => setProjectOpen(true) },
          canCode && { id: 'newSection', label: t('menu.newSection'), disabled: !sessionId, run: () => setSectionFor(sessionId) },
          canCode && null,
          local && { id: 'openFile', label: t('menu.openFile'), keys: 'Alt+Mod+Shift+KeyO', disabled: !panel?.openFile, run: () => panel?.openFile?.() },
          local && { id: 'openFolder', label: t('menu.openFolder'), keys: 'Mod+Shift+KeyO', run: () => void openFolder() },
          {
            id: 'reopenSession',
            label: t('menu.reopenSession'),
            keys: 'Mod+Shift+KeyT',
            disabled: closedPaths.length === 0,
            run: () => {
              const path = closedPaths.pop();
              if (path) void navigate(path);
            },
          },
          { id: 'reopenWindow', label: t('menu.reopenWindow'), disabled: !state.canReopenWindow, run: () => menu.run('reopenWindow') },
          null,
          { id: 'settings', label: t('settings.title'), keys: 'Mod+Comma', run: () => onOpenSettings() },
          null,
          { id: 'closeSession', label: t('menu.closeSession'), keys: 'Mod+KeyW', disabled: !sessionId, run: closeSession },
          { id: 'closeWindow', label: t('menu.closeWindow'), keys: 'Mod+Shift+KeyW', always: true, run: () => menu.run('closeWindow') },
          null,
          { id: 'exit', label: t('menu.exit'), run: () => menu.run('quit') },
        ],
      },
      {
        label: t('menu.edit'),
        items: [
          { id: 'undo', label: t('menu.undo'), hint: keysLabel('Mod+KeyZ'), run: edit('undo') },
          { id: 'redo', label: t('menu.redo'), hint: keysLabel(isMac ? 'Shift+Mod+KeyZ' : 'Mod+KeyY'), run: edit('redo') },
          null,
          { id: 'cut', label: t('menu.cut'), hint: keysLabel('Mod+KeyX'), run: edit('cut') },
          { id: 'copy', label: t('menu.copy'), hint: keysLabel('Mod+KeyC'), run: edit('copy') },
          { id: 'paste', label: t('menu.paste'), hint: keysLabel('Mod+KeyV'), run: edit('paste') },
          { id: 'delete', label: t('menu.delete'), run: edit('delete') },
          { id: 'selectAll', label: t('menu.selectAll'), hint: keysLabel('Mod+KeyA'), run: edit('selectAll') },
          null,
          { id: 'find', label: t('menu.findItem'), keys: 'Mod+KeyF', leaveToEditor: true, run: find.show },
          { id: 'findNext', label: t('menu.findNext'), keys: 'F3', leaveToEditor: true, run: () => find.step(1) },
          { id: 'findPrevious', label: t('menu.findPrevious'), keys: 'Shift+F3', leaveToEditor: true, run: () => find.step(-1) },
        ],
      },
      {
        label: t('menu.view'),
        items: [
          { id: 'palette', label: t('menu.palette'), hint: keysLabel('Mod+KeyK'), run: onOpenSearch },
          { id: 'sidebar', label: t('menu.sidebar'), keys: 'Mod+KeyB', checked: !sidebarCollapsed, run: toggleSidebar },
          { id: 'sidePanel', label: t('menu.sidePanel'), keys: 'Mod+Period', checked: Boolean(panel) && dockOpen, disabled: !panel, run: () => setDockOpen(!dockOpen) },
          null,
          ...PANELS.map(({ tool, label, keys }) => ({
            id: tool,
            label: t(label),
            keys,
            hint: TOOL_KEYS[tool],
            disabled: !panel?.tools.includes(tool),
            run: () => panel?.open(tool),
          })),
          { id: 'closePane', label: t('menu.closePane'), keys: 'Mod+Backslash', disabled: !panel?.closeActive, run: () => panel?.closeActive?.() },
          null,
          { id: 'actualSize', label: t('menu.actualSize'), keys: 'Mod+Digit0', always: true, disabled: zoom === 100, run: zoomTo(100) },
          { id: 'zoomIn', label: t('menu.zoomIn'), keys: 'Mod+Plus', always: true, disabled: zoom >= 150, run: zoomTo(ZOOM_STEPS.find((step) => step > zoom)) },
          { id: 'zoomOut', label: t('menu.zoomOut'), keys: 'Mod+Minus', always: true, disabled: zoom <= 80, run: zoomTo(ZOOM_STEPS.findLast((step) => step < zoom)) },
          null,
          { id: 'fullScreen', label: t('menu.fullScreen'), keys: 'F11', always: true, run: () => menu.run('fullScreen') },
          null,
          { id: 'reload', label: t('menu.reload'), run: () => menu.run('reload') },
        ],
      },
      {
        label: t('menu.go'),
        items: [
          { id: 'back', label: t('menu.back'), keys: isMac ? 'Mod+BracketLeft' : 'Alt+ArrowLeft', disabled: history?.canGoBack === false, run: () => void navigate(-1) },
          { id: 'forward', label: t('menu.forward'), keys: isMac ? 'Mod+BracketRight' : 'Alt+ArrowRight', disabled: history?.canGoForward === false, run: () => void navigate(1) },
          null,
          splitModes && { id: 'cloud', label: t('nav.cloud'), checked: mode === 'cloud', run: () => onMode('cloud') },
          splitModes && { id: 'local', label: t('nav.onThisComputer'), checked: mode === 'local', run: () => onMode('local') },
          splitModes && null,
          canCode && { id: 'previousSession', label: t('menu.previousSession'), keys: 'Mod+Shift+BracketLeft', leaveToEditor: true, run: moveSession(-1) },
          canCode && { id: 'nextSession', label: t('menu.nextSession'), keys: 'Mod+Shift+BracketRight', leaveToEditor: true, run: moveSession(1) },
          canCode && { id: 'waitingSession', label: t('menu.waitingSession'), keys: 'Mod+Shift+KeyJ', run: moveSession(1, true) },
          canCode && null,
          { id: 'search', label: t('menu.search'), keys: 'Mod+Shift+KeyK', leaveToEditor: true, run: onOpenSearch },
        ],
      },
      {
        label: t('menu.window'),
        items: [
          {
            id: 'moveToWindow',
            label: t('menu.moveToWindow'),
            disabled: !sessionId,
            run: () => {
              void desktop.openWindow?.(here);
              onNewSession();
            },
          },
          null,
          ...state.windows.map((win) => ({
            id: `window-${win.id}`,
            label: win.main ? t('menu.mainWindow') : windowLabel(win.route),
            checked: win.current,
            run: () => menu.run('focusWindow', win.id),
          })),
        ],
      },
      {
        label: t('menu.help'),
        items: [
          Boolean(guide) && { id: 'help', label: t('menu.appHelp'), keys: 'F1', leaveToEditor: true, run: () => openExternalLink(guide!) },
          { id: 'shortcuts', label: t('menu.shortcuts'), keys: 'Mod+Slash', leaveToEditor: true, run: () => setShortcutsOpen(true) },
          null,
          {
            id: 'troubleshooting',
            label: t('menu.troubleshooting'),
            items: [
              { id: 'devTools', label: t('menu.devTools'), keys: isMac ? 'Alt+Mod+KeyI' : 'Mod+Shift+KeyI', always: true, run: () => menu.run('devTools') },
              { id: 'changeServer', label: t('menu.changeServer'), run: () => menu.run('changeServer') },
            ],
          },
          null,
          { id: 'updates', label: t('menu.checkUpdates'), run: () => void desktop.settings?.checkUpdates() },
          { id: 'about', label: t('menu.about'), run: () => onOpenSettings('desktop') },
        ],
      },
    ];
  };

  const onKey = useEffectEvent((event: KeyboardEvent) => {
    if (event.defaultPrevented || event.isComposing) return;
    const target = event.target instanceof Element ? event.target : null;
    // Plain Ctrl keys belong to the shell while typing in the terminal.
    const chord = (isMac ? event.metaKey : event.ctrlKey) && (isMac || event.shiftKey || event.altKey);
    if (target?.closest('.xterm') && !chord && event.key !== 'F11') return;
    const match = flattenMenu(build().flatMap((group) => group.items)).find(
      (item) => item.keys && matchesKeys(event, item.keys),
    );
    if (!match) return;
    if (match.leaveToEditor && target?.closest('.monaco-editor')) return;
    if (!match.always && document.querySelector('[role="dialog"], [role="alertdialog"]')) return;
    event.preventDefault();
    event.stopPropagation();
    if (match.disabled) return;
    setOpen(false);
    match.run?.();
  });

  useEffect(() => {
    const keydown = (event: KeyboardEvent) => onKey(event);
    const focusin = (event: FocusEvent) => {
      const target = event.target as HTMLElement;
      if (target !== trigger.current && !target.closest('[role="menu"]')) lastFocus.current = target;
    };
    window.addEventListener('keydown', keydown, true);
    document.addEventListener('focusin', focusin);
    return () => {
      window.removeEventListener('keydown', keydown, true);
      document.removeEventListener('focusin', focusin);
    };
  }, []);

  const rememberSelection = () => {
    const current = window.getSelection();
    selection.current = current && !current.isCollapsed ? current.getRangeAt(0).cloneRange() : null;
  };

  return (
    <>
      <DropdownMenu
        open={open}
        onOpenChange={(next) => {
          setOpen(next);
          if (next) void menu.state().then(setState).catch(() => {});
        }}
      >
        <DropdownMenuTrigger asChild>
          <button
            ref={trigger}
            type="button"
            aria-label={t('menu.open')}
            title={t('menu.open')}
            onPointerDownCapture={rememberSelection}
            onKeyDownCapture={rememberSelection}
            className="cursor-pointer rounded-md p-1.5 text-muted-foreground hover:bg-accent hover:text-foreground data-[state=open]:bg-accent data-[state=open]:text-foreground"
          >
            <Menu className="h-4 w-4" aria-hidden="true" />
          </button>
        </DropdownMenuTrigger>
        <DropdownMenuContent
          align="start"
          className="min-w-32"
          onCloseAutoFocus={(event) => {
            const run = picked.current;
            picked.current = null;
            event.preventDefault();
            if (selection.current) {
              const current = window.getSelection();
              current?.removeAllRanges();
              current?.addRange(selection.current);
            } else {
              (lastFocus.current?.isConnected ? lastFocus.current : trigger.current)?.focus({ preventScroll: true });
            }
            // After the focus is back, so Paste and Undo reach the box the person was typing in.
            run?.();
          }}
        >
          {open &&
            build().map((group) => (
              <DropdownMenuSub key={group.label}>
                <DropdownMenuSubTrigger>
                  <span className="flex-1">{group.label}</span>
                  <ChevronRight className="h-3.5 w-3.5 text-muted-foreground" aria-hidden="true" />
                </DropdownMenuSubTrigger>
                <DropdownMenuSubContent className="max-h-[calc(100vh-1rem)] min-w-56 overflow-y-auto">
                  <MenuRows items={group.items} onPick={(run) => (picked.current = run)} />
                </DropdownMenuSubContent>
              </DropdownMenuSub>
            ))}
        </DropdownMenuContent>
      </DropdownMenu>
      <FindBar />
      {shortcutsOpen && <ShortcutsDialog groups={build()} onClose={() => setShortcutsOpen(false)} />}
      <ProjectFormDialog
        open={projectOpen}
        onOpenChange={setProjectOpen}
        onSaved={(created) => void navigate(`/projects/${created.id}`)}
      />
      {sectionFor && user && (
        <NewSectionDialog userId={user.id} sessionId={sectionFor} onClose={() => setSectionFor(null)} />
      )}
    </>
  );
}
