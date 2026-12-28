// Which Claude transcript belongs to which chat. Claude only remembers a local chat when the
// same SDK session is resumed.
import fs from 'node:fs';
import path from 'node:path';
import { app } from 'electron';
import { ctuDir } from '../ctuDir';
import { copyOldChats, findTranscript } from './chatFiles';
import { adoptOldSignIns } from './mcpOAuthStore';

const file = () => path.join(ctuDir(), 'chats.json');
const oldFile = () => path.join(app.getPath('userData'), 'local-sdk-sessions.json');
const oldRoot = () => path.join(app.getPath('userData'), 'claude-local-config');

function readAll(from: string): Record<string, string> {
  try {
    const parsed = JSON.parse(fs.readFileSync(from, 'utf8')) as unknown;
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return {};
    const out: Record<string, string> = {};
    for (const [key, value] of Object.entries(parsed as Record<string, unknown>)) {
      if (typeof value === 'string' && value.trim()) out[key] = value;
    }
    return out;
  } catch {
    return {};
  }
}

/** The Claude session of a chat, or null when its transcript is not on this computer. */
export function loadSdkSessionId(sessionId: string): string | null {
  const id = readAll(file())[sessionId];
  return id && findTranscript(ctuDir(), id) ? id : null;
}

export function saveSdkSessionId(sessionId: string, sdkSessionId: string): void {
  if (!sessionId || !sdkSessionId) return;
  const all = readAll(file());
  if (all[sessionId] === sdkSessionId) return;
  all[sessionId] = sdkSessionId;
  fs.mkdirSync(ctuDir(), { recursive: true, mode: 0o700 });
  fs.writeFileSync(`${file()}.new`, JSON.stringify(all, null, 2), { mode: 0o600 });
  fs.renameSync(`${file()}.new`, file());
}

let ready: Promise<void> | null = null;

/** Brings chats of older app versions into .ctu, once per start. Chats wait for it before they open. */
export function prepareChats(): Promise<void> {
  ready ??= (async () => {
    try {
      adoptOldSignIns(oldRoot());
      const result = await copyOldChats({
        oldRoot: oldRoot(),
        oldIds: readAll(oldFile()),
        configDir: ctuDir(),
        isKnown: (chatId) => loadSdkSessionId(chatId) !== null,
        remember: saveSdkSessionId,
      });
      if (result.failed) console.error(`${result.failed} older chats could not be copied into .ctu`);
    } catch (err) {
      console.error('Older chats could not be copied into .ctu', err);
    }
  })();
  return ready;
}
