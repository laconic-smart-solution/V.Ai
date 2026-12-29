import type { MergedToolItem, TimelineItem } from '@/stores/sessionEvents';

/** The tool Claude ends a reply with when the next move is the person's (backend/app/claude/task_list.py). */
export const NEXT_STEP_TOOL = 'mcp__vai_tasks__next_step';

export interface NextStep {
  key: string;
  recap: string;
  question: string;
  answers: string[];
}

const MAX_ANSWERS = 3;
const MAX_ANSWER_LENGTH = 60;

export function isNextStepTool(item: TimelineItem): boolean {
  return item.kind === 'tool' && item.name === NEXT_STEP_TOOL;
}

const text = (value: unknown) => (typeof value === 'string' ? value.replace(/\s+/g, ' ').trim() : '');

/** What Claude asked at the end of the newest reply, or null when nothing waits on the person. */
export function openNextStep(items: TimelineItem[]): NextStep | null {
  const asked = items.findLastIndex((item) => item.kind === 'event' && item.event.type === 'user_message');
  const call = items.slice(asked + 1).findLast((item): item is MergedToolItem => isNextStepTool(item));
  if (!call || call.isError) return null;
  const answers = Array.isArray(call.input.answers)
    ? call.input.answers
        .map(text)
        // The button must show all of what it sends, and must not start a "/" command.
        .filter((answer) => answer && answer.length <= MAX_ANSWER_LENGTH && !answer.startsWith('/'))
    : [];
  const question = text(call.input.question);
  if (!question || answers.length === 0) return null;
  return { key: call.key, recap: text(call.input.recap), question, answers: [...new Set(answers)].slice(0, MAX_ANSWERS) };
}
