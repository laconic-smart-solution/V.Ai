import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { ChatPreviewProvider } from '@/features/preview/ChatPreviewContext';
import type { SessionEventEnvelope } from '@/realtime/types';
import { buildTimeline } from '@/stores/sessionEvents';
import { ChatTimeline } from './ChatTimeline';
import { pastTense, toolOutput } from './toolSteps';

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

const call = (id: string, name: string, input: Record<string, unknown>) =>
  event('tool_call', { tool_use_id: id, name, input });
const result = (id: string, content = 'ok', extra = {}) => event('tool_result', { tool_use_id: id, content, ...extra });
const approve = (id: string, status: string) => event('permission_resolved', { approval_id: id, status });
const say = (content: string) => event('assistant_message', { content });
const OLD_IMAGE = `{"type":"image","source":{"type":"base64","data":"${'iVBOR'.repeat(50)}`;

function show(events: SessionEventEnvelope[], running = false, loadImage?: (path: string) => Promise<string>) {
  return render(
    <QueryClientProvider client={new QueryClient()}>
      <ChatPreviewProvider loadImage={loadImage}>
        <ChatTimeline items={buildTimeline(events, {})} running={running} />
      </ChatPreviewProvider>
    </QueryClientProvider>,
  );
}

describe('steps in the chat', () => {
  it('puts tools in a row under one line and leaves approved approvals out', async () => {
    show([
      call('a', 'Bash', { command: 'ls /srv', description: 'List the files' }),
      approve('1', 'APPROVED'),
      result('a'),
      event('thinking', { text: 'Now read it.' }),
      call('b', 'Bash', { command: 'cat x' }),
      approve('2', 'APPROVED'),
      result('b'),
      call('c', 'Read', { file_path: 'D:\\Dev\\notes.md' }),
      result('c'),
      say('All done.'),
    ]);
    expect(screen.queryByText(/Approval/)).not.toBeInTheDocument();
    expect(screen.queryByText('Listed the files')).not.toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Ran 2 commands, read a file' }));
    for (const row of ['Listed the files', 'Thought briefly', 'Ran cat x', 'Read notes.md']) {
      expect(screen.getByRole('button', { name: row })).toBeInTheDocument();
    }
    await userEvent.click(screen.getByRole('button', { name: 'Listed the files' }));
    expect(screen.getByText(/ls \/srv/)).toBeInTheDocument();
  });

  it('starts a new group after a message, and shows one step without a group', () => {
    show([
      call('a', 'Bash', { command: 'a' }), result('a'), call('b', 'Bash', { command: 'b' }), result('b'),
      say('Next.'),
      call('c', 'Bash', { command: 'c' }), result('c'),
    ]);
    expect(screen.getByRole('button', { name: 'Ran 2 commands' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Ran c' })).toBeInTheDocument();
  });

  it('names the current step while Claude works, and stops when the turn ended', () => {
    const events = [
      call('a', 'Bash', { command: 'a' }), result('a'),
      call('b', 'Bash', { command: 'b', description: 'Check the logs' }),
    ];
    const { unmount } = show(events, true);
    expect(screen.getByRole('button', { name: 'Check the logs' })).toBeInTheDocument();
    unmount();
    show(events, false);
    expect(screen.getByRole('button', { name: 'Ran 2 commands' })).toBeInTheDocument();
  });

  it('keeps denied and waiting approvals visible, and does not say a denied command ran', () => {
    show([
      event('permission_request', { approval_id: '1', tool_name: 'Bash', tool_input: {}, risk_level: 'high' }),
      approve('1', 'DENIED'),
      call('a', 'Bash', { command: 'rm x', description: 'Remove x' }),
      result('a', 'Denied', { is_error: true }),
      event('permission_request', { approval_id: '2', tool_name: 'PowerShell', tool_input: {}, risk_level: 'high' }),
    ]);
    expect(screen.getByText('DENIED')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Remove x\s*Failed/ })).toBeInTheDocument();
    expect(screen.getAllByText(/Approval requested for/)).toHaveLength(1);
  });

  it('shows the picture instead of its base64 text, also in older chats', async () => {
    const loadImage = vi.fn(async () => 'data:image/png;base64,AAAA');
    show([call('a', 'Read', { file_path: 'D:/Dev/shot.png' }), result('a', OLD_IMAGE)], false, loadImage);
    await userEvent.click(screen.getByRole('button', { name: 'Read shot.png' }));
    expect(await screen.findByRole('img', { name: 'shot.png' })).toHaveAttribute('src', 'data:image/png;base64,AAAA');
    expect(loadImage).toHaveBeenCalledWith('D:/Dev/shot.png');
    expect(screen.queryByText(/iVBOR/)).not.toBeInTheDocument();
  });

  it('uses the project path a server chat sends, and says when there is no picture', async () => {
    const loadImage = vi.fn(async () => Promise.reject(new Error('gone')));
    show([
      call('a', 'Read', { file_path: '/srv/p/shot.png' }),
      result('a', '[image]', { image_path: 'shot.png' }),
    ], false, loadImage);
    await userEvent.click(screen.getByRole('button', { name: 'Read shot.png' }));
    expect(await screen.findByText('The picture is not available.')).toBeInTheDocument();
    expect(loadImage).toHaveBeenCalledWith('shot.png');
  });

  it('keeps text next to a picture, and leaves unknown words alone', () => {
    expect(toolOutput(`Saved\n${OLD_IMAGE}"}}`)).toEqual({ text: 'Saved', image: true });
    expect(toolOutput('plain')).toEqual({ text: 'plain', image: false });
    expect(pastTense('Frobnicate it')).toBe('Frobnicate it');
  });
});
