// Shared MCP sign-in for every "On this computer" session on this computer.
import fs from 'node:fs';
import path from 'node:path';
import { app, safeStorage } from 'electron';
import { ctuDir } from '../ctuDir';
import { mergeOAuthMaps, readOAuthMap, type McpOAuthMap } from './mcpOAuth';

const sharedFile = () => path.join(app.getPath('userData'), 'mcp-oauth.bin');
// Claude's own file. All chats share it, as in Claude.
const credentialsFile = () => path.join(ctuDir(), '.credentials.json');

function canStore(): boolean {
  if (!safeStorage.isEncryptionAvailable()) return false;
  return process.platform !== 'linux' || safeStorage.getSelectedStorageBackend() !== 'basic_text';
}

function readJson(file: string): unknown {
  try {
    return JSON.parse(fs.readFileSync(file, 'utf8')) as unknown;
  } catch {
    return null;
  }
}

function loadShared(): McpOAuthMap {
  try {
    return readOAuthMap(JSON.parse(safeStorage.decryptString(fs.readFileSync(sharedFile()))) as unknown);
  } catch {
    return {};
  }
}

function saveShared(map: McpOAuthMap): void {
  if (!canStore() || Object.keys(map).length === 0) return;
  fs.writeFileSync(sharedFile(), safeStorage.encryptString(JSON.stringify({ mcpOAuth: map })), { mode: 0o600 });
}

function writeCredentials(map: McpOAuthMap): void {
  const current = readJson(credentialsFile());
  const base =
    current && typeof current === 'object' && !Array.isArray(current) ? (current as Record<string, unknown>) : {};
  const before = readOAuthMap(base);
  const merged = mergeOAuthMaps(before, map);
  // Other chats may be running with this file, so leave it alone when it is complete.
  if (JSON.stringify(merged) === JSON.stringify(before)) return;
  fs.mkdirSync(ctuDir(), { recursive: true, mode: 0o700 });
  fs.writeFileSync(credentialsFile(), JSON.stringify({ ...base, mcpOAuth: merged }), { mode: 0o600 });
}

/** Older versions of the app kept a sign-in file per chat. They are read once, until .ctu has its own. */
export function adoptOldSignIns(oldRoot: string): void {
  if (fs.existsSync(credentialsFile()) || !fs.existsSync(oldRoot)) return;
  const maps = fs
    .readdirSync(oldRoot)
    .map((name) => readOAuthMap(readJson(path.join(oldRoot, name, '.credentials.json'))));
  const merged = mergeOAuthMaps(loadShared(), ...maps);
  saveShared(merged);
  if (Object.keys(merged).length > 0) writeCredentials(merged);
}

/** Gives Claude the sign-ins kept by the app, for example after .ctu was deleted. */
export function restoreMcpOAuth(): void {
  writeCredentials(loadShared());
}

/** Keeps any new or refreshed sign-in for the next app start. */
export function rememberMcpOAuth(): void {
  saveShared(mergeOAuthMaps(loadShared(), readOAuthMap(readJson(credentialsFile()))));
}
