import type { MergedToolItem, TimelineItem } from '@/stores/sessionEvents';

/** The tool Claude saves a Word document with (backend/app/claude/documents.py). */
export const WORD_TOOL = 'mcp__vai_docs__create_word_document';
export const EDIT_TOOL_NAMES = new Set(['Write', 'Edit', 'MultiEdit', 'NotebookEdit', WORD_TOOL]);

export interface EditFileSummary {
  path: string;
  added: number;
  removed: number;
  /** The file was written, so it can be downloaded. */
  saved?: boolean;
}

export interface EditGroupItem {
  kind: 'edits';
  key: string;
  tools: MergedToolItem[];
}

export type ChatDisplayItem = TimelineItem | EditGroupItem;

function lineCount(text: string): number {
  if (!text) return 0;
  return text.replace(/\n$/, '').split('\n').length;
}

function filePath(input: Record<string, unknown>): string | null {
  const candidate = input.file_path ?? input.path ?? input.notebook_path;
  return typeof candidate === 'string' && candidate.trim() ? candidate : null;
}

export function isEditTool(item: TimelineItem): item is MergedToolItem {
  return item.kind === 'tool' && EDIT_TOOL_NAMES.has(item.name);
}

function isTurnBoundary(item: TimelineItem): boolean {
  if (item.kind !== 'event') return false;
  return (
    item.event.type === 'assistant_message' ||
    item.event.type === 'user_message' ||
    item.event.type === 'session_completed'
  );
}

export function toolEditStats(tool: MergedToolItem): EditFileSummary | null {
  const path = filePath(tool.input);
  if (!path) return null;
  if (tool.name === 'Write') {
    const content = typeof tool.input.content === 'string' ? tool.input.content : '';
    return { path, added: lineCount(content), removed: 0 };
  }
  if (tool.name === 'Edit') {
    const oldStr = typeof tool.input.old_string === 'string' ? tool.input.old_string : '';
    const newStr = typeof tool.input.new_string === 'string' ? tool.input.new_string : '';
    return { path, added: lineCount(newStr), removed: lineCount(oldStr) };
  }
  if (tool.name === 'MultiEdit' && Array.isArray(tool.input.edits)) {
    let added = 0;
    let removed = 0;
    for (const edit of tool.input.edits) {
      if (!edit || typeof edit !== 'object') continue;
      const row = edit as Record<string, unknown>;
      added += lineCount(typeof row.new_string === 'string' ? row.new_string : '');
      removed += lineCount(typeof row.old_string === 'string' ? row.old_string : '');
    }
    return { path, added, removed };
  }
  return { path, added: 0, removed: 0 };
}

export function summarizeEdits(tools: MergedToolItem[]): {
  files: EditFileSummary[];
  added: number;
  removed: number;
  running: boolean;
} {
  const byPath = new Map<string, EditFileSummary>();
  let running = false;
  for (const tool of tools) {
    if (tool.status === 'running') running = true;
    const stats = toolEditStats(tool);
    if (!stats) continue;
    const current = byPath.get(stats.path) ?? { path: stats.path, added: 0, removed: 0 };
    current.added += stats.added;
    current.removed += stats.removed;
    if (tool.status === 'completed' && !tool.isError) current.saved = true;
    byPath.set(stats.path, current);
  }
  const files = [...byPath.values()];
  return {
    files,
    added: files.reduce((sum, file) => sum + file.added, 0),
    removed: files.reduce((sum, file) => sum + file.removed, 0),
    running,
  };
}

export function formatEditCount(value: number): string {
  if (value < 1000) return String(value);
  const scaled = value / 1000;
  return `${scaled >= 10 ? Math.round(scaled) : scaled.toFixed(1).replace(/\.0$/, '')}k`;
}

/** Collapse file edits in one turn into a single Claude-style summary card. */
export function groupChatTimeline(items: TimelineItem[]): ChatDisplayItem[] {
  const out: ChatDisplayItem[] = [];
  let group: MergedToolItem[] | null = null;
  let groupIndex = -1;

  const writeGroup = () => {
    if (!group || groupIndex < 0) return;
    out[groupIndex] = { kind: 'edits', key: `edits-${group[0].key}`, tools: group };
  };

  for (const item of items) {
    if (isEditTool(item)) {
      if (!group) {
        group = [];
        groupIndex = out.length;
        out.push({ kind: 'edits', key: `edits-${item.key}`, tools: group });
      }
      group.push(item);
      writeGroup();
      continue;
    }
    if (isTurnBoundary(item)) {
      group = null;
      groupIndex = -1;
    }
    out.push(item);
  }
  return out;
}
