import type { SessionOut } from '@/api/types';
import type { SessionPrefs } from './sessionPrefs';

export function sessionHref(session: SessionOut): string {
  if (session.location === 'local') return `/local/${session.id}`;
  return session.project_id ? `/projects/${session.project_id}?session=${session.id}` : '/projects';
}

function activity(session: SessionOut): string {
  return session.last_activity_at ?? session.created_at;
}

/** Server chats are everywhere; a local chat only exists on the computer where it was started. */
export function isOnThisDevice(session: SessionOut, deviceId: string | null | undefined): boolean {
  return session.location !== 'local' || (Boolean(deviceId) && session.device_id === deviceId);
}

/** The chats of one side (this computer or the server), newest first. */
export function recentSessions(
  items: readonly SessionOut[],
  prefs: SessionPrefs,
  local: boolean,
  deviceId: string | null | undefined,
  archived = false,
): SessionOut[] {
  return items
    .filter((session) => (session.location === 'local') === local && isOnThisDevice(session, deviceId))
    .filter((session) => prefs.archived.includes(session.id) === archived)
    .sort((a, b) => activity(b).localeCompare(activity(a)));
}

/** The same chats from top to bottom of the sidebar: pinned, then each section, then the rest. */
export function sidebarOrder(recents: readonly SessionOut[], prefs: SessionPrefs): SessionOut[] {
  const pinned = recents.filter((session) => prefs.pinned.includes(session.id));
  const others = recents.filter((session) => !prefs.pinned.includes(session.id));
  return [
    ...pinned,
    ...prefs.sections.flatMap((name) => others.filter((session) => prefs.sectionOf[session.id] === name)),
    ...others.filter((session) => !prefs.sectionOf[session.id]),
  ];
}
