import type { TimelineItem } from '@/stores/sessionEvents';

// What the desktop app wrote when Stop closed Claude, before stops were saved as "interrupted".
const OLD_STOP = 'Claude Code process aborted by user';
// What Claude is told about a step that the stop cut off. It is not meant for people.
const CUT_OFF = /STOP what you are doing|Request interrupted by user|^(?:Aborted|Interrupted by developer)$/;

function isStop(item: TimelineItem): boolean {
  if (item.kind !== 'event') return false;
  const { type, data } = item.event;
  return (
    (type === 'session_completed' && data.subtype === 'interrupted') || (type === 'error' && data.message === OLD_STOP)
  );
}

function isTurnReport(item: TimelineItem): boolean {
  if (item.kind !== 'event') return false;
  const { type, data } = item.event;
  if (type === 'session_status') return data.status === 'FAILED' || data.status === 'COMPLETED';
  return type === 'usage' || type === 'session_completed' || (type === 'error' && data.message === OLD_STOP);
}

/** A turn the person stopped is not a failure: its report becomes one quiet line, like in Claude. */
export function quietStops(items: TimelineItem[]): TimelineItem[] {
  const out: TimelineItem[] = [];
  let turn: TimelineItem[] = [];
  const close = () => {
    const stop = turn.find(isStop);
    if (stop?.kind !== 'event') {
      out.push(...turn);
    } else {
      for (const item of turn) {
        if (item === stop) {
          const data = { subtype: 'interrupted', is_error: false };
          out.push({ ...stop, event: { ...stop.event, type: 'session_completed', data } });
        } else if (item.kind === 'tool' && (item.status === 'running' || (item.isError && CUT_OFF.test(item.result ?? '')))) {
          out.push({ ...item, status: 'stopped', isError: false, result: undefined });
        } else if (!isTurnReport(item)) {
          out.push(item);
        }
      }
    }
    turn = [];
  };
  for (const item of items) {
    if (item.kind === 'event' && item.event.type === 'user_message') close();
    turn.push(item);
  }
  close();
  return out;
}
