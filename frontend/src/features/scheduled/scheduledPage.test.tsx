import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { DesktopBridge, DesktopScheduled, ScheduledTask } from '@/platform/desktop';
import { ScheduledPage } from './ScheduledPage';

const task: ScheduledTask = {
  id: 't1',
  name: 'Morning check',
  prompt: 'Look around',
  folder: 'D:\\demo',
  model: 'claude-sonnet-5-6',
  permissionMode: 'default',
  repeat: 'weekly',
  time: '09:00',
  weekday: 1,
  enabled: true,
  nextRunAt: new Date(2027, 0, 11, 9).getTime(),
  runs: [
    { id: 'r2', at: 2, status: 'failed', error: 'Your credit has run out.' },
    { id: 'r1', at: 1, status: 'done', sessionId: 'chat-1' },
  ],
};

function show(tasks: ScheduledTask[]) {
  const scheduled = {
    list: vi.fn(async () => ({ ok: true as const, tasks })),
    save: vi.fn(async () => ({ ok: true as const })),
    setEnabled: vi.fn(async () => ({ ok: true as const })),
    remove: vi.fn(async () => ({ ok: true as const })),
    run: vi.fn(async () => ({ ok: true as const, sessionId: 'chat-2' })),
    onChange: vi.fn(() => () => undefined),
  } satisfies DesktopScheduled;
  window.laconicDesktop = {
    scheduled,
    localAgent: { pickFolder: async () => ({ ok: true, folder: 'D:\\picked' }) },
  } as unknown as DesktopBridge;
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <MemoryRouter>
        <ScheduledPage />
      </MemoryRouter>
    </QueryClientProvider>,
  );
  return scheduled;
}

afterEach(() => {
  delete window.laconicDesktop;
});

describe('ScheduledPage', () => {
  it('makes a task from a template', async () => {
    const user = userEvent.setup();
    const scheduled = show([]);
    await user.click(await screen.findByRole('button', { name: /Test check/ }));
    const dialog = within(await screen.findByRole('dialog'));
    expect(dialog.getByRole('button', { name: 'Save' })).toBeDisabled();
    await user.click(dialog.getByLabelText('Folder'));
    await user.selectOptions(dialog.getByLabelText('Permissions'), 'auto');
    expect(dialog.getByText(/without asking, also risky ones/)).toBeInTheDocument();
    await user.selectOptions(dialog.getByLabelText('Permissions'), 'default');
    await user.click(dialog.getByRole('button', { name: 'Save' }));
    expect(scheduled.save).toHaveBeenCalledWith(
      null,
      expect.objectContaining({
        name: 'Test check',
        folder: 'D:\\picked',
        repeat: 'weekly',
        weekday: 1,
        time: '09:00',
        permissionMode: 'default',
      }),
    );
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
  });

  it('shows when a task runs and what came of it', async () => {
    const user = userEvent.setup();
    const scheduled = show([task]);
    expect(await screen.findByText(/Every Monday at 09:00/)).toBeInTheDocument();
    expect(screen.getByText('Your credit has run out.')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /Done/ })).toHaveAttribute('href', '/local/chat-1');

    await user.click(screen.getByRole('button', { name: 'Run now' }));
    expect(scheduled.run).toHaveBeenCalledWith('t1');
    await user.click(screen.getByRole('button', { name: 'More for Morning check' }));
    await user.click(await screen.findByRole('menuitem', { name: 'Pause' }));
    expect(scheduled.setEnabled).toHaveBeenCalledWith('t1', false);
    await user.click(screen.getByRole('button', { name: 'More for Morning check' }));
    await user.click(await screen.findByRole('menuitem', { name: 'Delete' }));
    expect(scheduled.remove).not.toHaveBeenCalled();
    await user.click(await screen.findByRole('button', { name: 'Delete' }));
    expect(scheduled.remove).toHaveBeenCalledWith('t1');
  });
});
