import { fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import type { SessionEventEnvelope } from '@/realtime/types';
import { buildTimeline } from '@/stores/sessionEvents';
import { ChatTimeline } from './ChatTimeline';
import { NEXT_STEP_TOOL } from './nextStep';

let sequence = 0;
const event = (type: string, data: Record<string, unknown>) =>
  ({ event_id: `n${++sequence}`, session_id: 's1', sequence, type, data, created_at: '2026-12-28T08:00:00Z' }) as SessionEventEnvelope;
const ask = (input: Record<string, unknown> = {}) =>
  event('tool_call', {
    tool_use_id: `ask-${++sequence}`,
    name: NEXT_STEP_TOOL,
    input: { recap: 'The page is done.', question: 'Push it?', answers: ['Yes, push', 'Not yet'], ...input },
  });
const turn = (call = ask()) => [
  event('user_message', { content: 'Go' }),
  call,
  event('assistant_message', { content: 'Here is the answer.' }),
  event('session_completed', { is_error: false }),
];

function show(events: SessionEventEnvelope[], running = false) {
  const onAnswer = vi.fn();
  const view = render(
    <>
      <ChatTimeline items={buildTimeline(events, {})} running={running} onAnswer={onAnswer} />
      <textarea aria-label="draft" />
    </>,
  );
  return { onAnswer, ...view };
}
const box = () => screen.queryByRole('region', { name: 'Next step' });

describe('next step box', () => {
  it('sits below the answer and sends the clicked reply once', async () => {
    const { onAnswer, container } = show(turn());
    const text = container.textContent ?? '';
    expect(text.indexOf('Here is the answer.')).toBeLessThan(text.indexOf('Push it?'));
    expect(text).toContain('The page is done.');
    expect(text).not.toMatch(/next step/i);
    await userEvent.click(screen.getByRole('button', { name: 'Not yet' }));
    expect(onAnswer.mock.calls).toEqual([['Not yet']]);
    expect(box()).toBeNull();
  });

  it('answers with Ctrl+Enter, but not over a message being written', () => {
    const { onAnswer } = show(turn());
    const draft = screen.getByLabelText('draft');
    fireEvent.change(draft, { target: { value: 'something else' } });
    fireEvent.keyDown(draft, { key: 'Enter', ctrlKey: true });
    fireEvent.keyDown(document.body, { key: 'Enter' });
    expect(onAnswer).not.toHaveBeenCalled();
    fireEvent.change(draft, { target: { value: '' } });
    fireEvent.keyDown(draft, { key: 'Enter', ctrlKey: true });
    fireEvent.keyDown(draft, { key: 'Enter', ctrlKey: true });
    expect(onAnswer.mock.calls).toEqual([['Yes, push']]);
  });

  it('can be closed without answering', async () => {
    const { onAnswer } = show(turn());
    await userEvent.click(screen.getByRole('button', { name: 'Close' }));
    expect(box()).toBeNull();
    expect(onAnswer).not.toHaveBeenCalled();
  });

  it('is gone while Claude works, after a new message, and when it is incomplete', () => {
    for (const [events, running] of [
      [turn(), true],
      [[...turn(), event('user_message', { content: 'Something else' })], false],
      [turn(ask({ answers: [] })), false],
      [turn(ask({ answers: 'Yes' })), false],
      [turn(ask({ question: '' })), false],
      [turn(ask({ answers: ['/mcp', 'x'.repeat(61)] })), false],
    ] as const) {
      const { unmount, container } = show([...events], running);
      expect(box()).toBeNull();
      expect(container.textContent).not.toContain('Push it?');
      unmount();
    }
  });

  it('is not shown to someone who cannot answer', () => {
    render(<ChatTimeline items={buildTimeline(turn(), {})} />);
    expect(box()).toBeNull();
  });
});
