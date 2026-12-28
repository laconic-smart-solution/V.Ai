// Claude's transcripts inside the .ctu folder. Free of Electron so it can be unit-tested.
// Every chat shares one folder, as in Claude: projects/<project folder>/<chat>.jsonl
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** The transcript of one Claude session. */
export function findTranscript(configDir: string, sdkSessionId: string): string | null {
  const projects = path.join(configDir, 'projects');
  if (!UUID.test(sdkSessionId) || !fs.existsSync(projects)) return null;
  for (const name of fs.readdirSync(projects)) {
    const file = path.join(projects, name, `${sdkSessionId}.jsonl`);
    if (fs.existsSync(file)) return file;
  }
  return null;
}

/** The same transcript lines under another session id. A line cut off in the middle of a write is left out. */
export function renameSession(lines: string[], from: string, to: string): string[] {
  return lines.flatMap((line) => {
    try {
      const entry = JSON.parse(line) as { sessionId?: string } | null;
      if (!entry || typeof entry !== 'object') return [];
      return [JSON.stringify(entry.sessionId === from ? { ...entry, sessionId: to } : entry)];
    } catch {
      return [];
    }
  });
}

/** The newest transcript in a folder that holds one chat only, as older versions of the app kept them. */
function newestTranscript(configDir: string): string | null {
  const projects = path.join(configDir, 'projects');
  let best: { file: string; time: number } | null = null;
  if (!fs.existsSync(projects)) return null;
  for (const project of fs.readdirSync(projects, { withFileTypes: true })) {
    if (!project.isDirectory()) continue;
    for (const name of fs.readdirSync(path.join(projects, project.name))) {
      if (!name.endsWith('.jsonl') || !UUID.test(name.slice(0, -'.jsonl'.length))) continue;
      const file = path.join(projects, project.name, name);
      const time = fs.statSync(file).mtimeMs;
      if (!best || time > best.time) best = { file, time };
    }
  }
  return best?.file ?? null;
}

async function copyChat(source: string, configDir: string): Promise<string> {
  const oldId = path.basename(source, '.jsonl');
  // A forked chat used to keep the id of its original, which would now overwrite it.
  const id = findTranscript(configDir, oldId) ? crypto.randomUUID() : oldId;
  const target = path.join(configDir, 'projects', path.basename(path.dirname(source)));
  await fs.promises.mkdir(target, { recursive: true });
  const extras = path.join(path.dirname(source), oldId);
  if (fs.existsSync(extras)) await fs.promises.cp(extras, path.join(target, id), { recursive: true });
  const file = path.join(target, `${id}.jsonl`);
  const half = `${file}.copying`;
  if (id === oldId) {
    await fs.promises.copyFile(source, half);
  } else {
    const lines = (await fs.promises.readFile(source, 'utf8')).split('\n').filter((line) => line.trim());
    await fs.promises.writeFile(half, `${renameSession(lines, oldId, id).join('\n')}\n`, { mode: 0o600 });
  }
  const { atime, mtime } = await fs.promises.stat(source);
  await fs.promises.utimes(half, atime, mtime);
  await fs.promises.rename(half, file);
  return id;
}

/**
 * Copies chats from the older layout, one folder per chat, into the shared folder.
 * The old files stay as they are. A chat that fails is tried again at the next start.
 */
export async function copyOldChats(options: {
  oldRoot: string;
  oldIds: Record<string, string>;
  configDir: string;
  isKnown: (chatId: string) => boolean;
  remember: (chatId: string, sdkSessionId: string) => void;
}): Promise<{ copied: number; failed: number }> {
  const result = { copied: 0, failed: 0 };
  if (!fs.existsSync(options.oldRoot)) return result;
  for (const chatId of await fs.promises.readdir(options.oldRoot)) {
    if (!UUID.test(chatId) || options.isKnown(chatId)) continue;
    try {
      const folder = path.join(options.oldRoot, chatId);
      const saved = options.oldIds[chatId];
      const source = (saved && findTranscript(folder, saved)) || newestTranscript(folder);
      if (!source) continue;
      options.remember(chatId, await copyChat(source, options.configDir));
      result.copied += 1;
    } catch {
      result.failed += 1;
    }
  }
  return result;
}
