import { create } from 'zustand';
import { readableText } from './messageText';

/** Read aloud, with the voices already installed on the person's device. Nothing is sent anywhere. */

export const useSpeechStore = create<{ speaking: string | null }>(() => ({ speaking: null }));

export const canReadAloud = () =>
  typeof window !== 'undefined' && 'speechSynthesis' in window && 'SpeechSynthesisUtterance' in window;

/** What to say: the words of a reply, without code, link addresses or list symbols. */
export function speakableText(root: Element): string {
  const copy = root.cloneNode(true) as Element;
  copy.querySelectorAll('pre, [data-copy-skip]').forEach((el) => el.remove());
  return readableText(copy)
    .replace(/https?:\/\/([^\s/]+)\S*/g, '$1')
    .replace(/^\s*(?:[•☑☐]\s*)+/gm, '')
    .replace(/\t/g, ', ')
    .replace(/\n{2,}/g, '\n')
    .trim();
}

const SCRIPTS: [RegExp, string][] = [
  [/[\u3040-\u30ff]/g, 'ja'],
  [/[\uac00-\ud7af]/g, 'ko'],
  [/[\u4e00-\u9fff]/g, 'zh'],
  [/[\u1000-\u109f]/g, 'my'],
  [/[\u0e00-\u0e7f]/g, 'th'],
];

/** The language of a text by its letters; anything in Latin letters is read as English. */
export function textLanguage(text: string): string {
  const letters = text.match(/\p{L}/gu)?.length ?? 0;
  for (const [script, language] of SCRIPTS) {
    // Japanese is mostly Chinese characters, so a little kana is enough to tell.
    const share = language === 'ja' ? 0.05 : 0.2;
    if ((text.match(script)?.length ?? 0) > letters * share) return language;
  }
  return 'en';
}

/** Only voices on the device: browsers also list online ones, which send the text to a company. */
export function pickVoice(voices: SpeechSynthesisVoice[], language: string, locale: string) {
  const matches = voices.filter((v) => v.localService && v.lang.toLowerCase().split(/[-_]/)[0] === language);
  const wanted = (language === 'zh' && locale.startsWith('zh') ? locale : language === 'en' ? 'en-US' : language).toLowerCase();
  return (
    matches.find((v) => v.default) ??
    matches.find((v) => v.lang.toLowerCase().replace('_', '-') === wanted) ??
    matches[0]
  );
}

/** Short pieces, because browsers cut off or stall on long ones. */
export function speechChunks(text: string, max = 220): string[] {
  const chunks: string[] = [];
  for (const line of text.split('\n')) {
    let chunk = '';
    for (const part of line.match(/[^.!?。！？；;]+[.!?。！？；;]*\s*|[.!?。！？；;]+\s*/g) ?? []) {
      if (chunk && chunk.length + part.length > max) {
        chunks.push(chunk);
        chunk = '';
      }
      chunk += part;
      while (chunk.length > max) {
        const space = chunk.lastIndexOf(' ', max);
        const at = space > 0 ? space + 1 : max;
        chunks.push(chunk.slice(0, at));
        chunk = chunk.slice(at);
      }
    }
    if (chunk) chunks.push(chunk);
  }
  return chunks.map((c) => c.trim()).filter((c) => /[\p{L}\p{N}]/u.test(c));
}

/** Browsers fill the voice list a moment after it is first asked for. */
async function loadVoices(): Promise<SpeechSynthesisVoice[]> {
  const synth = window.speechSynthesis;
  if (synth.getVoices().length > 0) return synth.getVoices();
  await new Promise<void>((resolve) => {
    const done = () => {
      clearTimeout(timer);
      synth.removeEventListener('voiceschanged', done);
      resolve();
    };
    const timer = setTimeout(done, 1500);
    synth.addEventListener('voiceschanged', done);
  });
  return synth.getVoices();
}

let run = 0;
/** Held here because Chrome can drop an utterance, and its end event, while it is still speaking. */
let queue: SpeechSynthesisUtterance[] = [];

export function stopReading(key?: string): void {
  if (key !== undefined && useSpeechStore.getState().speaking !== key) return;
  run += 1;
  queue = [];
  useSpeechStore.setState({ speaking: null });
  if (canReadAloud()) window.speechSynthesis.cancel();
}

/** Reads one message, stopping any other. Says why when it cannot. */
export async function readAloud(
  key: string,
  text: string,
  locale: string,
): Promise<'ok' | 'empty' | 'no-voice' | 'failed'> {
  stopReading();
  const chunks = speechChunks(text);
  if (chunks.length === 0) return 'empty';
  const mine = run;
  useSpeechStore.setState({ speaking: key });
  const voice = pickVoice(await loadVoices(), textLanguage(text), locale);
  // Stopped, or another message started, while the voices were loading.
  if (mine !== run) return 'ok';
  if (!voice) {
    stopReading();
    return 'no-voice';
  }
  return new Promise((resolve) => {
    const finish = (result: 'ok' | 'failed') => {
      if (mine === run) stopReading();
      resolve(result);
    };
    queue = chunks.map((chunk, i) => {
      const utterance = new SpeechSynthesisUtterance(chunk);
      utterance.voice = voice;
      utterance.lang = voice.lang;
      if (i === chunks.length - 1) utterance.onend = () => finish('ok');
      utterance.onerror = (e) =>
        finish(mine !== run || e.error === 'canceled' || e.error === 'interrupted' ? 'ok' : 'failed');
      return utterance;
    });
    queue.forEach((utterance) => window.speechSynthesis.speak(utterance));
  });
}
