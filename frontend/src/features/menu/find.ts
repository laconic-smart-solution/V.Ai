import { create } from 'zustand';

/** Find in the page: marks the words with the browser's own highlights, without changing the page. */

const ALL = 'app-find';
const CURRENT = 'app-find-current';
const SKIP = 'script, style, .monaco-editor, .xterm, [aria-hidden="true"]';
const BLOCK = 'p, li, td, th, pre, h1, h2, h3, h4, h5, h6, blockquote, button, div, section, header, summary';

/** Every place the words appear under a root, also where bold or a link splits them. */
export function findRanges(root: Element, query: string): Range[] {
  if (!query) return [];
  const nodes: { node: Text; start: number }[] = [];
  let text = '';
  let block: Element | null = null;
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  while (walker.nextNode()) {
    const node = walker.currentNode as Text;
    const parent = node.parentElement;
    if (!parent || parent.closest(SKIP) || parent.checkVisibility?.() === false) continue;
    const nextBlock = parent.closest(BLOCK);
    // A line break keeps words of separate paragraphs apart.
    if (nextBlock !== block) text += '\n';
    block = nextBlock;
    nodes.push({ node, start: text.length });
    text += node.data;
  }
  const pattern = new RegExp(query.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'giu');
  const ranges: Range[] = [];
  let at = 0;
  for (const match of text.matchAll(pattern)) {
    const end = match.index + match[0].length;
    while (at < nodes.length - 1 && nodes[at + 1]!.start <= match.index) at += 1;
    let last = at;
    while (last < nodes.length - 1 && nodes[last + 1]!.start < end) last += 1;
    const range = document.createRange();
    range.setStart(nodes[at]!.node, match.index - nodes[at]!.start);
    range.setEnd(nodes[last]!.node, end - nodes[last]!.start);
    ranges.push(range);
  }
  return ranges;
}

interface FindState {
  open: boolean;
  query: string;
  count: number;
  /** Which match is the current one, from 0. */
  index: number;
  /** Goes up each time Find is asked for, so the box takes the cursor again. */
  asked: number;
  show: () => void;
  close: () => void;
  search: (query: string) => void;
  step: (by: 1 | -1) => void;
  /** The page changed: look again, without moving. */
  refresh: () => void;
}

let ranges: Range[] = [];

function paint(index: number): void {
  if (typeof CSS === 'undefined' || !CSS.highlights) return;
  const current = ranges[index];
  CSS.highlights.set(ALL, new Highlight(...ranges.filter((range) => range !== current)));
  CSS.highlights.set(CURRENT, new Highlight(...(current ? [current] : [])));
}

function look(query: string): number {
  const root = document.querySelector('main');
  ranges = root ? findRanges(root, query) : [];
  return ranges.length;
}

function reveal(index: number): void {
  ranges[index]?.startContainer.parentElement?.scrollIntoView?.({ block: 'center', inline: 'nearest' });
}

export const useFindStore = create<FindState>((set, get) => ({
  open: false,
  query: '',
  count: 0,
  index: 0,
  asked: 0,
  show() {
    set({ open: true, asked: get().asked + 1 });
    get().refresh();
  },
  close() {
    ranges = [];
    if (typeof CSS !== 'undefined') {
      CSS.highlights?.delete(ALL);
      CSS.highlights?.delete(CURRENT);
    }
    set({ open: false, count: 0, index: 0 });
  },
  search(query) {
    const count = look(query);
    set({ query, count, index: 0 });
    paint(0);
    reveal(0);
  },
  step(by) {
    if (!get().open) {
      get().show();
      if (get().query) reveal(get().index);
      return;
    }
    const count = look(get().query);
    const index = count ? (get().index + by + count) % count : 0;
    set({ count, index });
    paint(index);
    reveal(index);
  },
  refresh() {
    if (!get().open) return;
    const count = look(get().query);
    const index = Math.min(get().index, Math.max(0, count - 1));
    set({ count, index });
    paint(index);
  },
}));
