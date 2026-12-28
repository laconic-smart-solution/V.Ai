import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import type { SessionEventEnvelope } from '@/realtime/types';
import { buildTimeline } from '@/stores/sessionEvents';
import { ChatTimeline } from './ChatTimeline';

let n = 0;
const event = (type: string, data: Record<string, unknown>) =>
  ({
    event_id: `e${++n}`,
    session_id: 's1',
    sequence: n,
    type,
    data,
    created_at: '2026-12-28T00:00:00Z',
  }) as unknown as SessionEventEnvelope;

const show = (events: SessionEventEnvelope[]) =>
  render(
    <QueryClientProvider client={new QueryClient()}>
      <ChatTimeline items={buildTimeline(events, {})} />
    </QueryClientProvider>,
  ).container;

const usage = () => event('usage', { input_tokens: 0, output_tokens: 0, estimated_cost_usd: '0' });

describe('a turn the person stopped', () => {
  it('shows the text so far and one quiet line', () => {
    const chat = show([
      event('user_message', { content: 'hi' }),
      event('system', { subtype: 'init', model: 'claude-sonnet-5-6', tools: ['Bash'] }),
      event('assistant_message', { content: 'Half an ans' }),
      usage(),
      event('session_completed', { subtype: 'interrupted', is_error: false }),
      event('session_status', { status: 'COMPLETED' }),
    ]);
    expect(chat.textContent).toMatch(/^hiHalf an ans.*Stopped$/);
    expect(chat.textContent).not.toMatch(/Initialized|estimated|failed/i);
  });

  it('cleans up chats saved by older versions', () => {
    const chat = show([
      event('user_message', { content: 'hi' }),
      event('system', { subtype: 'init', model: 'claude-sonnet-5-6', tools: ['Bash'] }),
      usage(),
      event('session_completed', { subtype: 'error_during_execution', is_error: true, errors: ['[ede_diagnostic] x'] }),
      event('error', { code: 'LOCAL_RUNTIME_ERROR', message: 'Claude Code process aborted by user' }),
      event('session_status', { status: 'FAILED', reason: 'LOCAL_RUNTIME_ERROR' }),
    ]);
    expect(chat.textContent).toBe('hiStopped');
  });

  it('does not call the step that was cut off a failure, but keeps a real one', () => {
    show([
      event('user_message', { content: 'hi' }),
      event('tool_call', { tool_use_id: 'a', name: 'Bash', input: { command: 'one' } }),
      event('tool_result', { tool_use_id: 'a', is_error: true, content: 'exit code 1' }),
      event('assistant_message', { content: 'Trying again.' }),
      event('tool_call', { tool_use_id: 'b', name: 'Bash', input: { command: 'two', description: 'Run the tests' } }),
      event('tool_result', { tool_use_id: 'b', is_error: true, content: 'Rejected. STOP what you are doing and wait.' }),
      event('session_completed', { subtype: 'interrupted', is_error: false }),
    ]);
    expect(screen.getAllByText('Failed')).toHaveLength(1);
    expect(screen.getByText('Run the tests')).toBeInTheDocument();
  });

  it('still shows a real failure, also right after a stopped turn', () => {
    show([
      event('user_message', { content: 'one' }),
      event('session_completed', { subtype: 'interrupted', is_error: false }),
      event('user_message', { content: 'two' }),
      event('session_completed', { subtype: 'error_during_execution', is_error: true, errors: ['No credit'] }),
      event('error', { code: 'LOCAL_RUNTIME_ERROR', message: 'No credit left' }),
    ]);
    expect(screen.getByText('Turn failed')).toBeInTheDocument();
    expect(screen.getByText('No credit left')).toBeInTheDocument();
    expect(screen.getAllByText('Stopped')).toHaveLength(1);
  });
});
