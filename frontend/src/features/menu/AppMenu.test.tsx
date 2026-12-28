import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createMemoryRouter, RouterProvider } from 'react-router';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { queryKeys } from '@/api/queryKeys';
import type { SessionOut } from '@/api/types';
import { loadSessionPrefs, saveSessionPrefs } from '@/lib/sessionPrefs';
import type { DesktopBridge } from '@/platform/desktop';
import { THIS_DEVICE } from '@/platform/thisDevice';
import { usePanelStore } from '@/stores/panel';
import { useSettingsStore } from '@/stores/settings';
import { useUiStore } from '@/stores/ui';
import { AppMenu } from './AppMenu';
import { useFindStore } from './find';

vi.mock('@/auth/AuthProvider', () => ({ useAuth: () => ({ user: { id: 'u1' }, can: () => true }) }));

const session = (id: string, at: string, extra = {}) =>
  ({ id, title: `Chat ${id}`, location: 'local', device_id: 'dev1', status: 'COMPLETED', created_at: at, last_activity_at: at, ...extra }) as SessionOut;
const SESSIONS = [
  session('a', '2026-12-03'),
  session('b', '2026-12-02', { status: 'WAITING_FOR_APPROVAL' }),
  session('c', '2026-12-01'),
  session('elsewhere', '2026-12-04', { device_id: 'dev2' }),
];

const run = vi.fn();
const openWindow = vi.fn();
const props = { onNewSession: vi.fn(), onMode: vi.fn(), onOpenSearch: vi.fn(), onOpenSettings: vi.fn() };

function show(path = '/local/a') {
  const desktop = {
    platform: 'win32',
    openWindow,
    localAgent: { pickFolder: vi.fn().mockResolvedValue({ ok: true, folder: 'D:\\work' }) },
    menu: {
      run,
      pickFile: vi.fn(),
      state: () =>
        Promise.resolve({
          canReopenWindow: true,
          windows: [
            { id: 1, main: true, current: true, route: '/' },
            { id: 2, main: false, current: false, route: '/local/b' },
          ],
        }),
    },
  } as unknown as DesktopBridge & { menu: NonNullable<DesktopBridge['menu']> };
  const client = new QueryClient();
  client.setQueryData(queryKeys.sessions({ limit: 200, offset: 0 }), { items: SESSIONS });
  client.setQueryData(THIS_DEVICE, { deviceId: 'dev1' });
  const page = (
    <main>
      <AppMenu desktop={desktop} splitModes {...props} />
      <textarea aria-label="message" />
      <p>
        One <b>two</b> three. Two again.
      </p>
    </main>
  );
  const router = createMemoryRouter([{ path: '*', element: page }], { initialEntries: [path] });
  render(
    <QueryClientProvider client={client}>
      <RouterProvider router={router} />
    </QueryClientProvider>,
  );
  return router;
}

/** Radix opens submenus with the keyboard in tests, where nothing has a size to hover over. */
async function openGroup(name: string) {
  const user = userEvent.setup();
  await user.click(screen.getByRole('button', { name: 'App menu' }));
  const group = await screen.findByRole('menuitem', { name });
  act(() => group.focus());
  await user.keyboard('{ArrowRight}');
  await waitFor(() => expect(screen.getAllByRole('menu')).toHaveLength(2));
  return { user, menu: within(screen.getAllByRole('menu').at(-1)!) };
}

beforeEach(() => {
  vi.clearAllMocks();
  localStorage.clear();
  useUiStore.setState({ workspaceMode: 'local', sidebarCollapsed: false, toasts: [] });
  useSettingsStore.getState().update({ zoom: 100 });
});
afterEach(() => {
  act(() => useFindStore.getState().close());
  usePanelStore.setState({ panel: null });
});

it('has the same six menus as Claude', async () => {
  show();
  await userEvent.click(screen.getByRole('button', { name: 'App menu' }));
  expect(screen.getAllByRole('menuitem').map((item) => item.textContent)).toEqual(['File', 'Edit', 'View', 'Go', 'Window', 'Help']);
});

it('shows shortcuts and what is not possible now', async () => {
  show('/local');
  const { menu } = await openGroup('File');
  expect(menu.getByRole('menuitem', { name: /New Session/ })).toHaveTextContent('New SessionCtrl+N');
  expect(menu.getByRole('menuitem', { name: /Settings/ })).toHaveTextContent('Ctrl+Comma');
  expect(menu.getByRole('menuitem', { name: /Close Session/ })).toHaveAttribute('aria-disabled', 'true');
  expect(menu.getByRole('menuitem', { name: /Open File/ })).toHaveAttribute('aria-disabled', 'true');
});

it('gives the message box the cursor back before pasting', async () => {
  show();
  const box = screen.getByLabelText('message');
  await userEvent.click(box);
  let focused: Element | null = null;
  run.mockImplementationOnce(() => (focused = document.activeElement));
  const { user, menu } = await openGroup('Edit');
  await user.click(menu.getByRole('menuitem', { name: /Paste/ }));
  await waitFor(() => expect(run).toHaveBeenCalledWith('paste'));
  expect(focused).toBe(box);
});

it('lists the open windows and brings one forward', async () => {
  show();
  const { user, menu } = await openGroup('Window');
  expect(await menu.findByRole('menuitemcheckbox', { name: 'Main Window' })).toBeChecked();
  await user.click(menu.getByRole('menuitemcheckbox', { name: 'Chat b' }));
  await waitFor(() => expect(run).toHaveBeenCalledWith('focusWindow', 2));
});

it('runs shortcuts, also on a keyboard with other letters', () => {
  show();
  const box = screen.getByLabelText('message');
  fireEvent.keyDown(box, { key: 'n', code: 'KeyN', ctrlKey: true });
  fireEvent.keyDown(box, { key: 'ည', code: 'KeyN', ctrlKey: true });
  expect(props.onNewSession).toHaveBeenCalledTimes(2);
  fireEvent.keyDown(box, { key: 'n', code: 'KeyN' });
  expect(props.onNewSession).toHaveBeenCalledTimes(2);
  fireEvent.keyDown(box, { key: '+', code: 'Equal', ctrlKey: true, shiftKey: true });
  expect(useSettingsStore.getState().zoom).toBe(110);
  fireEvent.keyDown(box, { key: 'b', code: 'KeyB', ctrlKey: true });
  expect(useUiStore.getState().sidebarCollapsed).toBe(true);
});

it('leaves plain Ctrl keys to the terminal', () => {
  show();
  const shell = document.createElement('div');
  shell.className = 'xterm';
  document.querySelector('main')!.append(shell);
  fireEvent.keyDown(shell, { key: 'w', code: 'KeyW', ctrlKey: true });
  expect(props.onNewSession).not.toHaveBeenCalled();
  fireEvent.keyDown(shell, { key: 'W', code: 'KeyW', ctrlKey: true, shiftKey: true });
  expect(run).toHaveBeenCalledWith('closeWindow');
});

it('moves between chats in sidebar order and finds the waiting one', async () => {
  saveSessionPrefs('u1', { ...loadSessionPrefs('u1'), pinned: ['c'] });
  const router = show();
  const press = (key: string, code: string) =>
    act(async () => void fireEvent.keyDown(document.body, { key, code, ctrlKey: true, shiftKey: true }));
  await press('{', 'BracketLeft');
  expect(router.state.location.pathname).toBe('/local/c');
  await press('}', 'BracketRight');
  expect(router.state.location.pathname).toBe('/local/a');
  await press('J', 'KeyJ');
  expect(router.state.location.pathname).toBe('/local/b');
  await press('J', 'KeyJ');
  expect(useUiStore.getState().toasts[0]?.title).toBe('No session is waiting for you');
});

it('closes a chat and opens it again', async () => {
  const router = show();
  fireEvent.keyDown(document.body, { key: 'w', code: 'KeyW', ctrlKey: true });
  expect(props.onNewSession).toHaveBeenCalledOnce();
  await act(() => router.navigate('/local'));
  await act(async () => void fireEvent.keyDown(document.body, { key: 'T', code: 'KeyT', ctrlKey: true, shiftKey: true }));
  expect(router.state.location.pathname).toBe('/local/a');
});

it('opens and closes the side panels of the open chat', () => {
  const panel = { tools: ['preview'] as const, open: vi.fn(), closeActive: vi.fn() };
  usePanelStore.setState({ panel: () => panel });
  show();
  fireEvent.keyDown(document.body, { key: 'B', code: 'KeyB', ctrlKey: true, shiftKey: true });
  expect(panel.open).toHaveBeenCalledWith('preview');
  fireEvent.keyDown(document.body, { key: '\\', code: 'Backslash', ctrlKey: true });
  expect(panel.closeActive).toHaveBeenCalledOnce();
});

it('puts the open chat in a new section', async () => {
  show();
  const { user, menu } = await openGroup('File');
  await user.click(menu.getByRole('menuitem', { name: 'New Section…' }));
  await user.type(await screen.findByRole('textbox', { name: 'New section' }), 'School{Enter}');
  expect(loadSessionPrefs('u1')).toMatchObject({ sections: ['School'], sectionOf: { a: 'School' } });
});

it('finds words, also across bold text', async () => {
  show();
  fireEvent.keyDown(document.body, { key: 'f', code: 'KeyF', ctrlKey: true });
  const bar = await screen.findByRole('search');
  await userEvent.type(within(bar).getByRole('textbox'), 'two');
  expect(bar).toHaveTextContent('1/2');
  await userEvent.keyboard('{Enter}');
  expect(bar).toHaveTextContent('2/2');
  await userEvent.clear(within(bar).getByRole('textbox'));
  await userEvent.type(within(bar).getByRole('textbox'), 'one two three.');
  expect(bar).toHaveTextContent('1/1');
  await userEvent.type(within(bar).getByRole('textbox'), 'zzz');
  expect(bar).toHaveTextContent('No results');
  await userEvent.keyboard('{Escape}');
  expect(screen.queryByRole('search')).not.toBeInTheDocument();
});

it('lists every shortcut', async () => {
  show();
  fireEvent.keyDown(document.body, { key: '/', code: 'Slash', ctrlKey: true });
  const dialog = await screen.findByRole('dialog', { name: 'Keyboard Shortcuts' });
  expect(within(dialog).getByText('Next Waiting Session').parentElement).toHaveTextContent('Ctrl+Shift+J');
});
