import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { expect, it, vi } from 'vitest';
import type { SessionEventEnvelope } from '@/realtime/types';
import { buildTimeline } from '@/stores/sessionEvents';
import { ChatTimeline } from './ChatTimeline';
import { SendButton } from './SendButton';

it.each([
  { running: false, hasDraft: true, disabled: false, name: 'Send message', enabled: true },
  { running: false, hasDraft: false, disabled: false, name: 'Send message', enabled: false },
  { running: true, hasDraft: false, disabled: false, name: 'Stop', enabled: true },
  { running: true, hasDraft: true, disabled: false, name: 'Send message', enabled: true },
  { running: true, hasDraft: true, disabled: true, name: 'Stop', enabled: true },
])('is $name when running=$running, draft=$hasDraft, disabled=$disabled', async ({ name, enabled, ...state }) => {
  const onSend = vi.fn();
  const onStop = vi.fn();
  render(<SendButton {...state} onSend={onSend} onStop={onStop} />);
  await userEvent.click(screen.getByRole('button', { name }));
  expect(onSend).toHaveBeenCalledTimes(enabled && name === 'Send message' ? 1 : 0);
  expect(onStop).toHaveBeenCalledTimes(name === 'Stop' ? 1 : 0);
});

const event = (id: string, type: string, data: Record<string, unknown>) =>
  ({ event_id: id, session_id: 's', sequence: 1, type, data, created_at: '2026-12-28T00:00:00Z' }) as unknown as SessionEventEnvelope;

it('says Claude is working until something appears, and hides the usual status badges', () => {
  const events = [
    event('0', 'tool_call', { tool_use_id: 'old', name: 'Bash', input: { command: 'stopped before' } }),
    event('1', 'user_message', { content: 'hi' }),
    event('2', 'session_status', { status: 'RUNNING' }),
  ];
  const { rerender } = render(<ChatTimeline items={buildTimeline(events, {})} running />);
  expect(screen.getByRole('status')).toHaveTextContent('Working…');
  expect(screen.queryByText('RUNNING')).not.toBeInTheDocument();
  rerender(<ChatTimeline items={buildTimeline(events, { __root__: 'Hello' })} running />);
  expect(screen.queryByText('Working…')).not.toBeInTheDocument();
  rerender(<ChatTimeline items={buildTimeline([...events, event('3', 'session_status', { status: 'FAILED' })], {})} />);
  expect(screen.getByText('FAILED')).toBeInTheDocument();
  expect(screen.queryByText('Working…')).not.toBeInTheDocument();
});
