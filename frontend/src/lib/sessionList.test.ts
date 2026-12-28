import { expect, it } from 'vitest';
import type { SessionOut } from '@/api/types';
import { recentSessions } from './sessionList';
import type { SessionPrefs } from './sessionPrefs';

const prefs = { archived: ['old'], pinned: [], sections: [], sectionOf: {}, unread: [] } as unknown as SessionPrefs;
const chat = (id: string, location: string, device_id: string | null = null) =>
  ({ id, location, device_id, created_at: '2026-12-01' }) as SessionOut;
const chats = [
  chat('here', 'local', 'laptop'),
  chat('old', 'local', 'laptop'),
  chat('there', 'local', 'desk'),
  chat('unknown', 'local'),
  chat('cloud', 'server'),
];
const ids = (list: SessionOut[]) => list.map((session) => session.id);

it('lists only the local chats of this computer, and server chats everywhere', () => {
  expect(ids(recentSessions(chats, prefs, true, 'laptop'))).toEqual(['here']);
  expect(ids(recentSessions(chats, prefs, true, 'laptop', true))).toEqual(['old']);
  expect(ids(recentSessions(chats, prefs, true, 'desk'))).toEqual(['there']);
  expect(ids(recentSessions(chats, prefs, false, undefined))).toEqual(['cloud']);
});

it('lists no local chats while this computer is not known', () => {
  expect(recentSessions(chats, prefs, true, null)).toEqual([]);
  expect(recentSessions(chats, prefs, true, undefined)).toEqual([]);
});
