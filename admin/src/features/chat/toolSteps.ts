import type { MessageKey } from '@/i18n';
import type { EventTimelineItem, MergedToolItem, ThinkingTimelineItem, TimelineItem } from '@/stores/sessionEvents';
import { EDIT_TOOL_NAMES } from './editSummary';

type Translate = (key: MessageKey, vars?: Record<string, string | number>) => string;

const SHELL = new Set(['Bash', 'PowerShell']);
const EDIT = EDIT_TOOL_NAMES;
const SEARCH = new Set(['Grep', 'Glob']);
const READ = new Set(['Read', 'LS']);
const WEB = new Set(['WebSearch', 'WebFetch']);
const AGENT = new Set(['Task', 'Agent']);

export const isShellTool = (tool: MergedToolItem) => SHELL.has(tool.name);
export const isEditingTool = (tool: MergedToolItem) => EDIT.has(tool.name);
export const isAgentTool = (tool: MergedToolItem) => AGENT.has(tool.name);
export const hasFailed = (tool: MergedToolItem) => tool.status === 'failed' || Boolean(tool.isError);

export function toolFilePath(input: Record<string, unknown>): string | null {
  const path = input.file_path ?? input.path ?? input.notebook_path;
  return typeof path === 'string' && path.trim() ? path : null;
}

/** Claude describes a command as an order ("Check the logs"). Once it ran, people read "Checked the logs". */
const PAST: Record<string, string> = {
  add: 'Added', analyze: 'Analyzed', apply: 'Applied', ask: 'Asked', build: 'Built', call: 'Called',
  change: 'Changed', check: 'Checked', clean: 'Cleaned', clone: 'Cloned', commit: 'Committed', compare: 'Compared',
  compile: 'Compiled', confirm: 'Confirmed', convert: 'Converted', copy: 'Copied', count: 'Counted',
  create: 'Created', delete: 'Deleted', download: 'Downloaded', execute: 'Executed', extract: 'Extracted',
  fetch: 'Fetched', find: 'Found', fix: 'Fixed', format: 'Formatted', generate: 'Generated', get: 'Got',
  inspect: 'Inspected', install: 'Installed', kill: 'Stopped', launch: 'Launched', lint: 'Linted', list: 'Listed',
  load: 'Loaded', locate: 'Located', look: 'Looked', lower: 'Lowered', make: 'Made', measure: 'Measured', merge: 'Merged',
  move: 'Moved', open: 'Opened', print: 'Printed', pull: 'Pulled', push: 'Pushed', query: 'Queried',
  raise: 'Raised', reload: 'Reloaded', remove: 'Removed', rename: 'Renamed', replace: 'Replaced', rerun: 'Reran', reset: 'Reset', restart: 'Restarted',
  review: 'Reviewed', run: 'Ran', save: 'Saved', scan: 'Scanned', search: 'Searched', see: 'Saw', serve: 'Served',
  show: 'Showed', stage: 'Staged', start: 'Started', stop: 'Stopped', switch: 'Switched', take: 'Took',
  test: 'Tested', try: 'Tried', update: 'Updated', upload: 'Uploaded', use: 'Used', verify: 'Verified',
  view: 'Viewed', wait: 'Waited', write: 'Wrote',
};

export function pastTense(text: string): string {
  const [first = ''] = text.split(/\s/, 1);
  const past = PAST[first.toLowerCase()];
  return past ? past + text.slice(first.length) : text;
}

const text = (value: unknown) => (typeof value === 'string' ? value.replace(/\s+/g, ' ').trim() : '');
const baseName = (path: string) => path.split(/[\\/]/).filter(Boolean).pop() ?? path;

/** One line that says what a tool did, or is doing. */
export function toolLabel(tool: MergedToolItem, active: boolean, t: Translate): string {
  // A step the person stopped did not finish, so it is not "Ran" or "Edited".
  const running = active || tool.status === 'stopped';
  const { name, input } = tool;
  const description = text(input.description);
  if (SHELL.has(name)) {
    // A command that failed or was denied may not have done what it describes.
    const failed = hasFailed(tool);
    if (description) return running || failed ? description : pastTense(description);
    const command = text(input.command) || name;
    return failed ? command : t(running ? 'steps.running' : 'steps.ran', { text: command });
  }
  if (AGENT.has(name)) return description || t(running ? 'steps.using' : 'steps.used', { text: name });
  const path = toolFilePath(input);
  if (EDIT.has(name)) return t(running ? 'steps.editing' : 'steps.edited', { text: path ? baseName(path) : name });
  if (SEARCH.has(name)) {
    return t(running ? 'steps.searching' : 'steps.searched', { text: text(input.pattern) || name });
  }
  if (READ.has(name)) return t(running ? 'steps.reading' : 'steps.read', { text: path ? baseName(path) : name });
  const query = text(input.query);
  if (name === 'WebSearch' && query) {
    return t(running ? 'steps.searchingWeb' : 'steps.searchedWeb', { text: query });
  }
  if (name === 'WebFetch') return t(running ? 'steps.reading' : 'steps.read', { text: text(input.url) || name });
  const mcp = /^mcp__(.+?)__(.+)$/.exec(name);
  const shown = mcp ? `${mcp[2]!.replace(/_/g, ' ')} (${mcp[1]!.replace(/_/g, ' ')})` : name;
  return t(running ? 'steps.using' : 'steps.used', { text: shown });
}

/** "Ran 6 commands, read a file". */
export function stepsSummary(tools: MergedToolItem[], t: Translate): string {
  const kinds: [MessageKey, MessageKey, Set<string> | null][] = [
    ['steps.command', 'steps.commands', SHELL],
    ['steps.file', 'steps.files', READ],
    ['steps.search', 'steps.searches', SEARCH],
    ['steps.web', 'steps.webs', WEB],
    ['steps.agent', 'steps.agents', AGENT],
    ['steps.tool', 'steps.tools', null],
  ];
  const known = new Set(kinds.flatMap(([, , names]) => [...(names ?? [])]));
  const parts = kinds.flatMap(([one, many, names]) => {
    const count = tools.filter((tool) => (names ? names.has(tool.name) : !known.has(tool.name))).length;
    return count ? [t(count === 1 ? one : many, { count })] : [];
  });
  const line = parts.join(t('steps.join'));
  return line.charAt(0).toUpperCase() + line.slice(1);
}

// Chats recorded before the desktop app left pictures out hold them as (cut off) base64 text.
const IMAGE_JSON = /\{"type":"image","source":\{[^}]*(?:\}\}|$)/g;

/** Splits a tool's output into its text and whether it also returned a picture. */
export function toolOutput(result: string): { text: string; image: boolean } {
  const rest = result.replace(IMAGE_JSON, '[image]');
  const lines = rest.split('\n');
  const kept = lines.filter((line) => line.trim() !== '[image]');
  return { text: kept.join('\n').trim(), image: kept.length < lines.length };
}

// Claude shows these by working and by finishing. Stopped and failed chats still say so.
const USUAL_STATUS = new Set(['CREATED', 'INITIALIZING', 'RUNNING', 'WAITING_FOR_APPROVAL', 'COMPLETED']);

type Step = MergedToolItem | ThinkingTimelineItem | EventTimelineItem;

export interface StepsItem {
  kind: 'steps';
  key: string;
  /** Tools, and the thinking between them. */
  steps: Step[];
  tools: MergedToolItem[];
}

const status = (item: EventTimelineItem) => String((item.event.data as { status?: string }).status ?? '').toUpperCase();
const approvalId = (item: EventTimelineItem) => String((item.event.data as { approval_id?: string }).approval_id ?? '');

/** Puts the tools Claude used in a row under one line, like Claude does. */
export function groupSteps<T extends { kind: string }>(items: (TimelineItem | T)[]): (TimelineItem | T | StepsItem)[] {
  const settled = new Set(
    (items as TimelineItem[]).flatMap((item) =>
      item.kind === 'event' && item.event.type === 'permission_resolved' ? [approvalId(item)] : [],
    ),
  );
  const out: (TimelineItem | T | StepsItem)[] = [];
  let steps: Step[] = [];

  const close = () => {
    const tools = steps.filter((step): step is MergedToolItem => step.kind === 'tool');
    if (tools.length === 0 || steps.length === 1) out.push(...steps);
    else out.push({ kind: 'steps', key: `steps-${tools[0]!.key}`, steps, tools });
    steps = [];
  };

  for (const entry of items) {
    const item = entry as TimelineItem;
    if (item.kind === 'tool' || (item.kind === 'thinking' && !item.live)) {
      steps.push(item);
      continue;
    }
    if (item.kind === 'event') {
      const { type } = item.event;
      if (type === 'thinking') {
        steps.push(item);
        continue;
      }
      // The step itself shows that it was allowed. Waiting and denied approvals stay visible.
      if (type === 'permission_resolved' && ['APPROVED', 'CANCELLED'].includes(status(item))) continue;
      if (type === 'permission_request' && settled.has(approvalId(item))) continue;
      if (type === 'session_status' && USUAL_STATUS.has(status(item))) continue;
    }
    close();
    out.push(entry);
  }
  close();
  return out;
}
