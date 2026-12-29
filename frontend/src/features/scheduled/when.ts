import type { useI18n } from '@/i18n';
import type { ScheduledTaskInput } from '@/platform/desktop';

export function weekdayName(day: number, locale: string): string {
  // 3 January 2027 is a Sunday.
  return new Intl.DateTimeFormat(locale, { weekday: 'long' }).format(new Date(2027, 0, 3 + day));
}

export function momentLabel(at: number, locale: string): string {
  return new Intl.DateTimeFormat(locale, {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  }).format(at);
}

/** "Weekdays at 09:00" */
export function repeatLabel(
  task: Pick<ScheduledTaskInput, 'repeat' | 'time' | 'weekday'>,
  { t, locale }: Pick<ReturnType<typeof useI18n>, 't' | 'locale'>,
): string {
  return t(`scheduled.when.${task.repeat}`, {
    time: task.time,
    minute: task.time.slice(3),
    day: weekdayName(task.weekday, locale),
  });
}
