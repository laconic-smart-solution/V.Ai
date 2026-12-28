import type {
  PermissionRequestData,
  PermissionResolvedData,
  SessionEventEnvelope,
  ToolCallData,
  ToolResultData,
} from '@/realtime/types';
import table from './permissionRules.json';

export type ChatPlace = 'server' | 'local';
export type ChatMode = 'default' | 'plan' | 'auto';
export type RuleOutcome = 'allow' | 'ask' | 'deny';

/**
 * The modes that differ. "acceptEdits" behaves like the normal mode here, because edits inside the
 * project never ask.
 */
export const chatModes = (place: ChatPlace) => table.modes[place] as ChatMode[];

export function chatMode(saved: string | undefined, place: ChatPlace): ChatMode {
  return chatModes(place).find((mode) => mode === saved) ?? 'default';
}

/**
 * The app's own rules, in Claude's notation. The rules are enforced elsewhere (backend
 * `claude/permissions.py`, desktop `local/policy.ts`); a test on each side checks this list.
 */
export function appRules(place: ChatPlace, mode: ChatMode, outcome: RuleOutcome): string[] {
  const column = chatModes(place).indexOf(mode);
  return (table.rules as { rule: string; server?: string[]; local?: string[] }[])
    .filter((entry) => entry[place]?.[column] === outcome)
    .map((entry) => entry.rule);
}

export interface BlockedAction {
  key: string;
  /** What Claude tried, such as "Bash(git push)". */
  action: string;
  by: 'rule' | 'you' | 'timeout';
  reason?: string;
}

const MAX_BLOCKED = 20;
// Chats from before the rename say V Ai.
const POLICY = /Blocked by (?:V Ai|ctu) policy: ([^\n]+)/;

function describe(tool: string, input: Record<string, unknown> | undefined): string {
  const detail = [input?.command, input?.file_path, input?.notebook_path, input?.path, input?.url, input?.query].find(
    (value): value is string => typeof value === 'string' && value !== '',
  );
  return detail ? `${tool}(${detail})` : tool;
}

/** What Claude was stopped from doing in the loaded part of this chat, newest first. */
export function blockedActions(events: SessionEventEnvelope[]): BlockedAction[] {
  const calls = new Map<string, ToolCallData>();
  const requests = new Map<string, PermissionRequestData>();
  const blocked: BlockedAction[] = [];
  for (const event of events) {
    if (event.type === 'tool_call') {
      const call = event.data as unknown as ToolCallData;
      calls.set(call.tool_use_id, call);
    } else if (event.type === 'permission_request') {
      const request = event.data as unknown as PermissionRequestData;
      requests.set(request.approval_id, request);
    } else if (event.type === 'permission_resolved') {
      const done = event.data as unknown as PermissionResolvedData & { tool_name?: string; reason?: string };
      const status = String(done.status).toUpperCase();
      if (status !== 'DENIED' && status !== 'EXPIRED') continue;
      const request = requests.get(done.approval_id);
      const rule = done.decided_by === 'local_policy';
      blocked.push({
        key: event.event_id,
        action: describe(request?.tool_name ?? done.tool_name ?? '?', request?.tool_input),
        by: rule ? 'rule' : status === 'EXPIRED' ? 'timeout' : 'you',
        reason: rule ? done.reason : undefined,
      });
    } else if (event.type === 'tool_result') {
      const result = event.data as unknown as ToolResultData;
      if (!result.is_error || typeof result.content !== 'string') continue;
      const call = calls.get(result.tool_use_id);
      const tool = call?.name ?? result.name ?? '?';
      // On this computer the refusal comes first, without what was tried; the result adds it.
      const known = blocked.findLast(
        (item) => item.by === 'rule' && item.action === tool && item.reason && result.content.includes(item.reason),
      );
      const reason = POLICY.exec(result.content)?.[1];
      if (known) known.action = describe(tool, call?.input);
      else if (reason) blocked.push({ key: event.event_id, action: describe(tool, call?.input), by: 'rule', reason });
    }
  }
  return blocked.reverse().slice(0, MAX_BLOCKED);
}
