import { act, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { SessionEventEnvelope } from '@/realtime/types';
import { buildTimeline } from '@/stores/sessionEvents';
import { useUiStore } from '@/stores/ui';
import { ChatTimeline } from './ChatTimeline';
import type { MessageActions } from './messageActions';
import { timeAgo } from './messageText';
import { pickVoice, speakableText, speechChunks, stopReading, textLanguage } from './speech';

let sequence = 0;
const event = (type: string, content: string, id: string, data = {}) =>
  ({
    event_id: id,
    session_id: 's1',
    sequence: (sequence += 1),
    type,
    data: { content, message_id: `m-${id}`, ...data },
    created_at: '2026-12-26T00:00:00Z',
  }) as unknown as SessionEventEnvelope;

const chat = () => [
  event('user_message', 'Hi', 'u1'),
  event('assistant_message', 'Let me look.', 'a1'),
  event('assistant_message', 'First answer.', 'a2'),
  event('user_message', 'And now?', 'u2'),
  event('assistant_message', 'Second **answer**.\n\n```js\nskip();\n```', 'a3'),
];

const show = (events: SessionEventEnvelope[], props: { messageActions?: MessageActions; running?: boolean } = {}) =>
  render(<ChatTimeline items={buildTimeline(events, {})} {...props} />);

const voice = (name: string, lang: string, extra = {}) =>
  ({ name, lang, localService: true, default: false, voiceURI: name, ...extra }) as SpeechSynthesisVoice;

class FakeUtterance {
  voice: SpeechSynthesisVoice | null = null;
  lang = '';
  onend?: () => void;
  onerror?: (e: { error: string }) => void;
  text: string;
  constructor(text: string) {
    this.text = text;
  }
}

describe('buttons under a reply', () => {
  const spoken: FakeUtterance[] = [];
  const cancel = vi.fn();
  let voices: SpeechSynthesisVoice[];

  beforeEach(() => {
    spoken.length = 0;
    cancel.mockClear();
    voices = [voice('Zira', 'en-US')];
    useUiStore.setState({ toasts: [] });
    vi.stubGlobal('SpeechSynthesisUtterance', FakeUtterance);
    vi.stubGlobal('speechSynthesis', {
      getVoices: () => voices,
      speak: (u: FakeUtterance) => spoken.push(u),
      cancel,
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
    });
  });
  afterEach(() => {
    stopReading();
    vi.unstubAllGlobals();
  });

  it('puts one row under the last message of each finished reply', () => {
    const { unmount } = show(chat());
    expect(screen.getAllByRole('toolbar')).toHaveLength(2);
    unmount();
    show(chat(), { running: true });
    expect(screen.getAllByRole('toolbar')).toHaveLength(1);
  });

  it('copies, forks and pins that reply', async () => {
    const user = userEvent.setup();
    const writeText = vi.spyOn(navigator.clipboard, 'writeText').mockResolvedValue(undefined);
    const actions = { fork: vi.fn(), togglePin: vi.fn() };
    const events = chat();
    show(events, { messageActions: actions });
    const row = within(screen.getAllByRole('toolbar')[0]!);
    await user.click(row.getByRole('button', { name: 'Copy message' }));
    expect(writeText).toHaveBeenCalledWith('First answer.');
    expect(await row.findByRole('button', { name: 'Message copied' })).toBeInTheDocument();
    await user.click(row.getByRole('button', { name: 'Fork from here' }));
    expect(actions.fork).toHaveBeenCalledWith(events[2]);
    await user.click(row.getByRole('button', { name: 'Pin as chapter' }));
    expect(actions.togglePin).toHaveBeenCalledWith(events[2], 'First answer.');
  });

  it('reads a reply without its code, then goes back to the speaker button', async () => {
    const user = userEvent.setup();
    show(chat());
    await user.click(screen.getAllByRole('button', { name: 'Read aloud' })[1]!);
    await waitFor(() => expect(spoken.map((u) => u.text)).toEqual(['Second answer.']));
    expect(spoken[0]!.voice?.name).toBe('Zira');
    expect(screen.getByRole('button', { name: 'Stop reading' })).toBeInTheDocument();
    act(() => spoken[0]!.onend?.());
    expect(screen.queryByRole('button', { name: 'Stop reading' })).not.toBeInTheDocument();
    expect(useUiStore.getState().toasts).toHaveLength(0);
  });

  it('stops on a second click, on another message, and when leaving the chat', async () => {
    const user = userEvent.setup();
    const { unmount } = show(chat());
    await user.click(screen.getAllByRole('button', { name: 'Read aloud' })[0]!);
    await user.click(screen.getByRole('button', { name: 'Stop reading' }));
    expect(screen.getAllByRole('button', { name: 'Read aloud' })).toHaveLength(2);

    await user.click(screen.getAllByRole('button', { name: 'Read aloud' })[0]!);
    await user.click(screen.getByRole('button', { name: 'Read aloud' }));
    // The first message's late "canceled" must not end the second one.
    act(() => spoken[1]?.onerror?.({ error: 'canceled' }));
    expect(screen.getAllByRole('button', { name: 'Stop reading' })).toHaveLength(1);
    cancel.mockClear();
    unmount();
    expect(cancel).toHaveBeenCalled();
  });

  it('says so when the device has no voice for the language', async () => {
    const user = userEvent.setup();
    voices = [voice('Zira', 'en-US'), voice('Online', 'zh-CN', { localService: false })];
    show([event('assistant_message', '你好，页面已经准备好了。', 'zh')]);
    await user.click(screen.getByRole('button', { name: 'Read aloud' }));
    await waitFor(() =>
      expect(useUiStore.getState().toasts[0]?.title).toBe('This device has no voice for this language'),
    );
    expect(spoken).toHaveLength(0);
  });
});

describe('what is read', () => {
  it('leaves out code, link addresses and bullets', () => {
    const root = document.createElement('div');
    root.innerHTML =
      '<p>See https://example.com/a/b?c=1 now.</p><ul><li>one</li><li>two</li></ul><pre>code()</pre><p>Run <code>npm test</code>.</p>';
    expect(speakableText(root)).toBe('See example.com now.\none\ntwo\nRun npm test.');
  });

  it('splits long text without losing words', () => {
    const text = `${'word '.repeat(120)}end. Next one!`;
    const chunks = speechChunks(text);
    expect(chunks.every((c) => c.length <= 220)).toBe(true);
    expect(chunks.join(' ')).toBe(text);
    expect(speechChunks('...\n—')).toEqual([]);
  });

  it('picks the language and a matching voice', () => {
    expect(['Hello there', '你好 world', 'これはページです', '안녕하세요', 'မင်္ဂလာပါ'].map(textLanguage)).toEqual([
      'en', 'zh', 'ja', 'ko', 'my',
    ]);
    const list = [voice('A', 'en-GB'), voice('B', 'en-US'), voice('C', 'zh-CN'), voice('D', 'zh-TW')];
    expect(pickVoice(list, 'en', 'en')?.name).toBe('B');
    expect(pickVoice(list, 'zh', 'zh-TW')?.name).toBe('D');
    expect(pickVoice(list, 'my', 'en')).toBeUndefined();
  });
});

it('says how long ago', () => {
  const at = (seconds: number) => timeAgo('2026-12-26T00:00:00Z', Date.parse('2026-12-26T00:00:00Z') + seconds * 1000, 'en');
  expect([5, 60, 7200, 172_800].map(at)).toEqual(['now', '1 minute ago', '2 hours ago', '2 days ago']);
});
