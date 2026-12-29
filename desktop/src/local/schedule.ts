// When a scheduled task is due, and what a saved task may contain. No Electron here, so it can be tested.
import path from 'node:path';
import type { LocalPermissionMode } from './types';

export type Repeat = 'manual' | 'hourly' | 'daily' | 'weekdays' | 'weekly';

export interface TaskInput {
  name: string;
  prompt: string;
  folder: string;
  model: string;
  permissionMode: LocalPermissionMode;
  repeat: Repeat;
  /** "HH:MM" on this computer's clock. An hourly task only uses the minutes. */
  time: string;
  /** 0 is Sunday. Only a weekly task uses it. */
  weekday: number;
}

const REPEATS: Repeat[] = ['manual', 'hourly', 'daily', 'weekdays', 'weekly'];
const MODES: LocalPermissionMode[] = ['default', 'plan', 'auto'];

/** The task as it may be saved, or null when something is missing or not allowed. */
export function readTaskInput(value: unknown): TaskInput | null {
  if (!value || typeof value !== 'object') return null;
  const raw = value as Record<string, unknown>;
  const text = (key: string, max: number) => {
    const found = raw[key];
    return typeof found === 'string' && found.trim() && found.length <= max ? found.trim() : null;
  };
  const name = text('name', 80);
  const prompt = text('prompt', 20_000);
  const folder = text('folder', 1024);
  const model = text('model', 100);
  const time = text('time', 5);
  const repeat = REPEATS.find((choice) => choice === raw.repeat);
  const permissionMode = MODES.find((choice) => choice === raw.permissionMode);
  const weekday = raw.weekday;
  if (!name || !prompt || !folder || !path.isAbsolute(folder) || !repeat || !permissionMode) return null;
  if (!model || !/^[A-Za-z0-9._-]+$/.test(model)) return null;
  if (!time || !/^([01]\d|2[0-3]):[0-5]\d$/.test(time)) return null;
  if (typeof weekday !== 'number' || !Number.isInteger(weekday) || weekday < 0 || weekday > 6) return null;
  return { name, prompt, folder, model, permissionMode, repeat, time, weekday };
}

/** The first time after `after` (milliseconds) that the task is due; null when only a person starts it. */
export function nextRun(task: Pick<TaskInput, 'repeat' | 'time' | 'weekday'>, after: number): number | null {
  if (task.repeat === 'manual') return null;
  const [hour, minute] = task.time.split(':').map(Number) as [number, number];
  const from = new Date(after);
  if (task.repeat === 'hourly') {
    const at = new Date(after);
    at.setMinutes(minute, 0, 0);
    // Added as plain time, so an hour the clock repeats or skips cannot return a moment in the past.
    return at.getTime() > after ? at.getTime() : at.getTime() + 3_600_000;
  }
  for (let days = 0; days <= 8; days++) {
    // Built from the calendar date, so "09:00" stays 09:00 when the clocks change.
    const at = new Date(from.getFullYear(), from.getMonth(), from.getDate() + days, hour, minute);
    if (at.getTime() <= after) continue;
    const day = at.getDay();
    if (task.repeat === 'weekdays' && (day === 0 || day === 6)) continue;
    if (task.repeat === 'weekly' && day !== task.weekday) continue;
    return at.getTime();
  }
  return null;
}
