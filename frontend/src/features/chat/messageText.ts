import type { SessionEventEnvelope } from '@/realtime/types';
import type { TimelineItem } from '@/stores/sessionEvents';

/** Stable id of a message: a live local message gets a new event_id once it is saved on the server. */
export function messageKey(event: SessionEventEnvelope): string {
  const clientId = event.data.client_event_id;
  return typeof clientId === 'string' && clientId ? clientId : event.event_id;
}

/** Key of the last thing the user said. */
export function newestUserMessage(items: TimelineItem[]): string | undefined {
  const item = items.findLast((it) => it.kind === 'event' && it.event.type === 'user_message');
  return item?.kind === 'event' ? messageKey(item.event) : undefined;
}

const BLOCKS = new Set([
  'P', 'DIV', 'H1', 'H2', 'H3', 'H4', 'H5', 'H6', 'UL', 'OL', 'LI', 'PRE', 'BLOCKQUOTE', 'TABLE', 'TR', 'HR',
]);
const SPACED = new Set(['P', 'H1', 'H2', 'H3', 'H4', 'H5', 'H6', 'UL', 'OL', 'PRE', 'BLOCKQUOTE', 'TABLE']);

/** The text of a rendered message as people read it: no Markdown symbols and no button labels. */
export function readableText(root: Element): string {
  let out = '';
  const breakLine = (count: number) => {
    if (!out) return;
    const have = /\n*$/.exec(out)![0].length;
    out += '\n'.repeat(Math.max(0, count - have));
  };

  const walk = (node: Node, depth: number) => {
    if (node.nodeType === Node.TEXT_NODE) {
      const text = (node.textContent ?? '').replace(/\s+/g, ' ');
      out += /(^|\s)$/.test(out) ? text.trimStart() : text;
      return;
    }
    if (!(node instanceof Element) || node.hasAttribute('data-copy-skip')) return;
    const tag = node.tagName;
    if (tag === 'BR') {
      out += '\n';
      return;
    }
    if (tag === 'IMG') {
      out += node.getAttribute('alt') ?? '';
      return;
    }
    if (tag === 'INPUT') {
      out += (node as HTMLInputElement).checked ? '☑ ' : '☐ ';
      return;
    }
    const gap = SPACED.has(tag) && !node.closest('li') ? 2 : 1;
    if (BLOCKS.has(tag)) breakLine(gap);
    if (tag === 'PRE') {
      const lines = node.querySelectorAll('[data-code-line]');
      out += lines.length
        ? Array.from(lines, (line) => (line.textContent ?? '').replace(/\n$/, '')).join('\n')
        : (node.textContent ?? '').replace(/\n$/, '');
      breakLine(gap);
      return;
    }
    if (tag === 'LI') {
      const list = node.parentElement;
      const number =
        list?.tagName === 'OL'
          ? Number(list.getAttribute('start') ?? 1) + Array.from(list.children).indexOf(node)
          : null;
      const task = node.querySelector(':scope > input, :scope > p > input');
      out += '  '.repeat(Math.max(0, depth - 1)) + (number !== null ? `${number}. ` : task ? '' : '• ');
      // A loose list wraps its text in <p>, which must stay on the bullet's own line.
      const first = node.firstElementChild;
      for (const child of node.childNodes) {
        if (child === first && first.tagName === 'P') first.childNodes.forEach((c) => walk(c, depth));
        else walk(child, depth);
      }
      breakLine(1);
      return;
    }
    if ((tag === 'TD' || tag === 'TH') && node.previousElementSibling) out += '\t';
    const nested = tag === 'UL' || tag === 'OL' ? depth + 1 : depth;
    node.childNodes.forEach((child) => walk(child, nested));
    if (BLOCKS.has(tag)) breakLine(gap);
  };

  root.childNodes.forEach((child) => walk(child, 0));
  return out.replace(/[ \t]+\n/g, '\n').trim();
}

/** One short line that names a message in the chapter list and as an attached file. */
export function messageLabel(text: string, max = 60): string {
  const line = text
    .replace(/```[\w-]*|[`*#>|]/g, '')
    .replace(/\[([^\]]+)\]\([^)]*\)/g, '$1')
    .replace(/\s+/g, ' ')
    .trim();
  const chars = Array.from(line);
  return chars.length > max ? `${chars.slice(0, max).join('').trimEnd()}…` : line;
}

/** The last thing Claude said in each turn. A turn still being answered has no last message yet. */
export function finishedReplies(items: TimelineItem[], running: boolean): string[] {
  const keys: string[] = [];
  let last: string | null = null;
  for (const item of items) {
    if (item.kind !== 'event') continue;
    const { type, data } = item.event;
    if (type === 'user_message') {
      if (last) keys.push(last);
      last = null;
    } else if (
      type === 'assistant_message' &&
      !data.parent_tool_use_id &&
      typeof data.content === 'string' &&
      data.content.trim()
    ) {
      last = messageKey(item.event);
    }
  }
  if (last && !running) keys.push(last);
  return keys;
}

const STEPS: [Intl.RelativeTimeFormatUnit, number][] = [
  ['year', 31_536_000],
  ['month', 2_592_000],
  ['week', 604_800],
  ['day', 86_400],
  ['hour', 3_600],
  ['minute', 60],
];

/** "2 days ago", in the language of the app. */
export function timeAgo(iso: string, now: number, locale: string): string {
  const seconds = Math.max(0, (now - Date.parse(iso)) / 1000);
  if (!Number.isFinite(seconds)) return '';
  for (const [unit, size] of STEPS) {
    if (seconds >= size) return new Intl.RelativeTimeFormat(locale).format(-Math.floor(seconds / size), unit);
  }
  return new Intl.RelativeTimeFormat(locale, { numeric: 'auto' }).format(0, 'second');
}
