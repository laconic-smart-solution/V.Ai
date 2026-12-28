import { fireEvent, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { describe, expect, it, vi } from 'vitest';
import type { SessionEventEnvelope } from '@/realtime/types';
import { buildTimeline } from '@/stores/sessionEvents';
import { ChatTimeline } from './ChatTimeline';
import { newestUserMessage } from './messageText';
import { appRules, blockedActions, chatMode } from './permissions';
import { PermissionsCard } from './PermissionsCard';
import { useSlashCommands } from './useSlashCommands';

let sequence = 0;
const event = (type: string, data: Record<string, unknown>): SessionEventEnvelope => {
  sequence += 1;
  return {
    event_id: `e${sequence}`,
    session_id: 's',
    sequence,
    type,
    data,
    created_at: '2026-12-28T00:00:00Z',
  } as SessionEventEnvelope;
};

const blockedOnServer = [
  event('tool_call', { tool_use_id: 't1', name: 'Bash', input: { command: 'shutdown /s' } }),
  event('tool_result', {
    tool_use_id: 't1',
    is_error: true,
    content: 'Blocked by V Ai policy: Command matches a blocked pattern',
  }),
  event('permission_request', { approval_id: 'a1', tool_name: 'Bash', tool_input: { command: 'git push' } }),
  event('permission_resolved', { approval_id: 'a1', status: 'DENIED', decided_by: 'u' }),
  event('permission_request', { approval_id: 'a2', tool_name: 'Bash', tool_input: { command: 'npm i' } }),
  event('permission_resolved', { approval_id: 'a2', status: 'APPROVED', decided_by: 'u' }),
  event('tool_call', { tool_use_id: 't2', name: 'Bash', input: { command: 'npm test' } }),
  event('tool_result', { tool_use_id: 't2', is_error: true, content: '1 test failed' }),
];

describe('blocked actions', () => {
  it('lists what the rules and the user stopped, newest first, but not ordinary errors', () => {
    expect(blockedActions(blockedOnServer).map(({ action, by, reason }) => [action, by, reason])).toEqual([
      ['Bash(git push)', 'you', undefined],
      ['Bash(shutdown /s)', 'rule', 'Command matches a blocked pattern'],
    ]);
  });

  it('joins the two events a refusal makes on this computer', () => {
    const reason = 'Terminal commands are disabled in plan mode.';
    const events = [
      event('tool_call', { tool_use_id: 't3', name: 'Bash', input: { command: 'npm test' } }),
      event('permission_resolved', {
        approval_id: 'r1', status: 'DENIED', decided_by: 'local_policy', tool_name: 'Bash', reason,
      }),
      event('tool_result', { tool_use_id: 't3', is_error: true, content: reason }),
    ];
    expect(blockedActions(events)).toMatchObject([{ action: 'Bash(npm test)', by: 'rule', reason }]);
  });
});

describe('Permissions card', () => {
  it('shows the mode, the rules of that mode, and changes the mode', async () => {
    const user = userEvent.setup();
    const onChangeMode = vi.fn();
    render(<PermissionsCard place="local" savedMode="default" events={[]} onChangeMode={onChangeMode} />);
    const card = screen.getByRole('region', { name: 'Permissions' });
    expect(card).toHaveTextContent('Permission mode: Ask permissions');
    expect(within(card).getByRole('tab', { name: 'Allow' })).toHaveAttribute('data-state', 'active');

    await user.click(within(card).getByRole('tab', { name: 'Ask' }));
    const rules = within(card).getByRole('button', { name: /Rules set by the app/ });
    expect(rules).toHaveTextContent(String(appRules('local', 'default', 'ask').length));
    await user.click(rules);
    expect(within(card).getByText('Bash(git push *)')).toBeInTheDocument();

    await user.click(within(card).getByRole('button', { name: 'Change mode' }));
    await user.click(await screen.findByRole('menuitem', { name: /^Auto/ }));
    expect(onChangeMode).toHaveBeenCalledExactlyOnceWith('auto');
  });

  it('opens on what was blocked, and never offers Auto in a Cloud chat', async () => {
    const user = userEvent.setup();
    render(<PermissionsCard place="server" savedMode="auto" events={blockedOnServer} onChangeMode={vi.fn()} />);
    expect(screen.getByText('Bash(shutdown /s)')).toBeInTheDocument();
    expect(screen.getByText('You said no')).toBeInTheDocument();
    expect(chatMode('auto', 'server')).toBe('default');
    await user.click(screen.getByRole('button', { name: 'Change mode' }));
    expect(await screen.findAllByRole('menuitem')).toHaveLength(2);
  });

  it('can be left open when the chat closes, also where scrolling returns a promise', () => {
    const scroll = vi.fn(() => Promise.resolve());
    Object.defineProperty(Element.prototype, 'scrollIntoView', { configurable: true, value: scroll });
    try {
      const { unmount } = render(
        <PermissionsCard place="local" savedMode="default" events={[]} onChangeMode={vi.fn()} />,
      );
      expect(scroll).toHaveBeenCalled();
      expect(unmount).not.toThrow();
    } finally {
      Reflect.deleteProperty(Element.prototype, 'scrollIntoView');
    }
  });

  it('stays above the next message', () => {
    const first = [event('user_message', { content: 'first' }), event('assistant_message', { content: 'reply' })];
    const later = [...first, event('user_message', { content: 'second' })];
    const card = { after: newestUserMessage(buildTimeline(first, {}, {})), node: <p>CARD</p> };
    const { container, rerender } = render(<ChatTimeline items={buildTimeline(first, {}, {})} card={card} />);
    expect(container.textContent).toMatch(/first.*reply.*CARD/s);
    rerender(<ChatTimeline items={buildTimeline(later, {}, {})} card={card} />);
    expect(container.textContent).toMatch(/first.*reply.*CARD.*second/s);
    expect(screen.getAllByText('CARD')).toHaveLength(1);
  });
});

function Composer({ onSend, run }: { onSend: (text: string) => void; run: () => void }) {
  const [prompt, setPrompt] = useState('');
  const slash = useSlashCommands([{ name: 'permissions', hint: 'slash.permissions', run }], prompt, setPrompt);
  return (
    <div>
      {slash.menu}
      <textarea
        aria-label="box"
        value={prompt}
        onChange={(e) => setPrompt(e.target.value)}
        onKeyDown={(e) => {
          if (slash.onKeyDown(e) || e.key !== 'Enter') return;
          e.preventDefault();
          if (!slash.runTyped(prompt)) onSend(prompt);
        }}
        {...slash.inputProps}
      />
    </div>
  );
}

describe('/ commands', () => {
  it('opens while typing, runs on Enter and is never sent', async () => {
    const user = userEvent.setup();
    const [onSend, run] = [vi.fn(), vi.fn()];
    render(<Composer onSend={onSend} run={run} />);
    const box = screen.getByRole('textbox', { name: 'box' });
    await user.type(box, '/per');
    expect(screen.getByRole('option', { name: /permissions/ })).toHaveAttribute('aria-selected', 'true');
    expect(screen.getByText('per').tagName).toBe('STRONG');
    await user.keyboard('{Enter}');
    expect(run).toHaveBeenCalledTimes(1);
    expect(box).toHaveValue('');

    await user.type(box, '/permissions{Escape}');
    expect(screen.queryByRole('listbox')).not.toBeInTheDocument();
    await user.keyboard('{Enter}');
    expect(run).toHaveBeenCalledTimes(2);
    expect(onSend).not.toHaveBeenCalled();
  });

  it('leaves other messages alone', async () => {
    const user = userEvent.setup();
    const [onSend, run] = [vi.fn(), vi.fn()];
    render(<Composer onSend={onSend} run={run} />);
    const box = screen.getByRole('textbox', { name: 'box' });
    fireEvent.change(box, { target: { value: 'look in /per' } });
    expect(screen.queryByRole('listbox')).not.toBeInTheDocument();
    await user.type(box, '{Enter}');
    expect(onSend).toHaveBeenCalledWith('look in /per');
    expect(run).not.toHaveBeenCalled();
  });
});
