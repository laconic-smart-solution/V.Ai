import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import type { SessionEventEnvelope } from '@/realtime/types';
import { buildTimeline } from '@/stores/sessionEvents';
import { ChatTimeline } from './ChatTimeline';
import type { FileAction } from './EditedFilesCard';
import { WORD_TOOL } from './editSummary';

const FILE = '泰国BOI口播文案_5条.docx';

function show(isError: boolean, fileAction?: FileAction) {
  const events = [
    ['tool_call', { tool_use_id: 'w', name: WORD_TOOL, input: { file_path: FILE, content: '# 标题' } }],
    ['tool_result', { tool_use_id: 'w', name: WORD_TOOL, is_error: isError, content: '' }],
  ].map(
    ([type, data], i) =>
      ({ event_id: `e${i}`, session_id: 's1', sequence: i + 1, type, data, created_at: '2026-12-30T00:00:00Z' }) as SessionEventEnvelope,
  );
  render(<ChatTimeline items={buildTimeline(events, {})} fileAction={fileAction} />);
}

describe('files Claude saved', () => {
  it('downloads a Word document from the chat, without line counts', async () => {
    const run = vi.fn();
    show(false, { kind: 'download', run });
    expect(screen.getByText(FILE)).toBeInTheDocument();
    expect(screen.queryByText('+0')).toBeNull();
    await userEvent.click(screen.getByRole('button', { name: 'Download' }));
    expect(run).toHaveBeenCalledWith(FILE);
  });

  it('offers nothing for a file that was not saved, or where the page cannot download', () => {
    show(true, { kind: 'download', run: vi.fn() });
    show(false);
    expect(screen.queryByRole('button', { name: 'Download' })).toBeNull();
  });
});
