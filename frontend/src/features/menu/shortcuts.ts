/** Keyboard shortcuts of the app menu, written like "Mod+Shift+KeyK" (Mod is Ctrl, or ⌘ on a Mac). */

export const isMac = typeof navigator !== 'undefined' && /mac/i.test(navigator.platform);

/** One name for keys that sit in two places on the keyboard. */
const SAME_KEY: Record<string, string> = {
  Equal: 'Plus',
  NumpadAdd: 'Plus',
  NumpadSubtract: 'Minus',
  Numpad0: 'Digit0',
};

const NAMES: Record<string, string> = {
  BracketLeft: '[',
  BracketRight: ']',
  Backslash: '\\',
  Slash: '/',
  Plus: '+',
  Minus: '-',
  Digit0: '0',
  ArrowLeft: isMac ? '←' : 'Left Arrow',
  ArrowRight: isMac ? '→' : 'Right Arrow',
  Comma: isMac ? ',' : 'Comma',
  Period: isMac ? '.' : 'Period',
};

export function matchesKeys(event: KeyboardEvent, keys: string): boolean {
  const parts = keys.split('+');
  const wanted = parts.pop();
  // Letters follow the typed letter, except on layouts such as Burmese, Thai or Chinese.
  const code = /^[a-z]$/i.test(event.key) ? `Key${event.key.toUpperCase()}` : event.code;
  if ((SAME_KEY[code] ?? code) !== wanted) return false;
  const mod = isMac ? event.metaKey : event.ctrlKey;
  const other = isMac ? event.ctrlKey : event.metaKey;
  return (
    !other &&
    mod === parts.includes('Mod') &&
    event.altKey === parts.includes('Alt') &&
    // "+" needs Shift on most keyboards.
    (wanted === 'Plus' || event.shiftKey === parts.includes('Shift'))
  );
}

export function keysLabel(keys: string): string {
  const parts = keys.split('+');
  const last = parts.pop() ?? '';
  const name = NAMES[last] ?? last.replace(/^Key/, '');
  if (!isMac) return [...parts.map((part) => (part === 'Mod' ? 'Ctrl' : part)), name].join('+');
  const symbols: Record<string, string> = { Mod: '⌘', Alt: '⌥', Shift: '⇧' };
  return parts.map((part) => symbols[part] ?? part).join('') + name;
}
