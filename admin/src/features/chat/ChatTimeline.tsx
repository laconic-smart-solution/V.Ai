import { Fragment, type ReactNode, useMemo, useState } from 'react';
import { useI18n } from '@/i18n';
import type { TimelineItem } from '@/stores/sessionEvents';
import { ChatEventItem, type ChatEventItemProps } from './ChatEventItem';
import { EditedFilesCard, type FileAction } from './EditedFilesCard';
import { groupChatTimeline } from './editSummary';
import { type MessageActions, MessageActionsContext } from './messageActions';
import { finishedReplies, messageKey } from './messageText';
import { NextStepCard } from './NextStepCard';
import { openNextStep } from './nextStep';
import { placeTaskLists } from './taskList';
import { quietStops } from './stoppedTurn';
import { StepsCard } from './StepsCard';
import { TaskListCard } from './TaskListCard';
import { groupSteps } from './toolSteps';

const NO_ACTIONS: MessageActions = {};

/** Something the app shows between the messages. It is not part of the chat and is not saved. */
export interface TimelineCard {
  /** Key of the newest message from the user when it was opened; it stays above the next one. */
  after: string | undefined;
  node: ReactNode;
}

/** Key of the message the card goes above, or undefined to show it at the end. */
function messageAfter(items: TimelineItem[], after: string | undefined): string | undefined {
  const asked = items.flatMap((it) => (it.kind === 'event' && it.event.type === 'user_message' ? [it.key] : []));
  const at = items.findIndex((it) => it.kind === 'event' && messageKey(it.event) === after);
  if (after === undefined) return asked[0];
  return at < 0 ? undefined : asked[asked.indexOf(items[at]!.key) + 1];
}

export function ChatTimeline({
  items,
  onOpenFile,
  projectId,
  pendingApprovals,
  submittingApproval,
  onDecideApproval,
  messageActions = NO_ACTIONS,
  running = false,
  card,
  onAnswer,
  fileAction,
}: {
  items: TimelineItem[];
  messageActions?: MessageActions;
  /** Claude is still working on the newest turn. */
  running?: boolean;
  card?: TimelineCard | null;
  /** Sends an answer to Claude's closing question. Without it the question is not shown. */
  onAnswer?: (answer: string) => void;
  /** Adds a button to the files Claude saved. */
  fileAction?: FileAction;
} & Omit<ChatEventItemProps, 'item' | 'active'>) {
  const { t } = useI18n();
  const context = useMemo(() => {
    const last = items.findLast(
      (item) =>
        item.kind === 'event' &&
        (item.event.type === 'user_message' || item.event.type === 'assistant_message'),
    );
    const replies = finishedReplies(items, running);
    return {
      ...messageActions,
      replies: new Set(replies),
      newestReply: replies.at(-1),
      tabStop: last?.kind === 'event' ? messageKey(last.event) : undefined,
    };
  }, [items, messageActions, running]);

  // Nothing else on screen moves yet: no text is coming in, and no step or question is open.
  const last = items.at(-1);
  // A stopped turn can leave a step that never reported back, so only this turn counts.
  const asked = Math.max(
    0,
    items.findLastIndex((item) => item.kind === 'event' && item.event.type === 'user_message'),
  );
  const waiting =
    running &&
    Object.keys(pendingApprovals ?? {}).length === 0 &&
    !(last?.kind === 'streaming' || (last?.kind === 'thinking' && last.live)) &&
    !items.slice(asked).some((item) => item.kind === 'tool' && item.status === 'running');

  const nextStep = useMemo(() => (running ? null : openNextStep(items)), [items, running]);
  // Answered or closed. The answer itself takes a moment to appear in the chat.
  const [settled, setSettled] = useState<string>();

  const cardAbove = card ? messageAfter(items, card.after) : undefined;

  return (
    <MessageActionsContext value={context}>
      {groupSteps(placeTaskLists(groupChatTimeline(quietStops(items)))).map((item) =>
        item.kind === 'tasks' ? (
          <TaskListCard key={item.key} intro={item.intro} steps={item.steps} active={item.active} />
        ) : item.kind === 'edits' ? (
          <EditedFilesCard key={item.key} tools={item.tools} onOpenFile={onOpenFile} fileAction={fileAction} />
        ) : item.kind === 'steps' ? (
          <StepsCard
            key={item.key}
            item={item}
            active={running}
            renderStep={(step) => <ChatEventItem item={step} active={running} onOpenFile={onOpenFile} />}
          />
        ) : (
          <Fragment key={item.key}>
            {cardAbove === item.key && card?.node}
            <ChatEventItem
              item={item}
              active={running}
              onOpenFile={onOpenFile}
              projectId={projectId}
              pendingApprovals={pendingApprovals}
              submittingApproval={submittingApproval}
              onDecideApproval={onDecideApproval}
            />
          </Fragment>
        ),
      )}
      {waiting && (
        <p role="status" className="animate-pulse px-1 py-1 text-sm text-muted-foreground motion-reduce:animate-none">
          {t('steps.working')}
        </p>
      )}
      {nextStep && onAnswer && nextStep.key !== settled && (
        <NextStepCard
          key={nextStep.key}
          step={nextStep}
          onAnswer={(answer) => {
            setSettled(nextStep.key);
            onAnswer(answer);
          }}
          onDismiss={() => setSettled(nextStep.key)}
        />
      )}
      {!cardAbove && card?.node}
    </MessageActionsContext>
  );
}
