import { useMemo } from 'react';
import type { TimelineItem } from '@/stores/sessionEvents';
import { ChatEventItem, type ChatEventItemProps } from './ChatEventItem';
import { EditedFilesCard } from './EditedFilesCard';
import { groupChatTimeline } from './editSummary';
import { type MessageActions, MessageActionsContext } from './messageActions';
import { finishedReplies, messageKey } from './messageText';
import { placeTaskLists } from './taskList';
import { TaskListCard } from './TaskListCard';

const NO_ACTIONS: MessageActions = {};

export function ChatTimeline({
  items,
  onOpenFile,
  projectId,
  pendingApprovals,
  submittingApproval,
  onDecideApproval,
  messageActions = NO_ACTIONS,
  running = false,
}: {
  items: TimelineItem[];
  messageActions?: MessageActions;
  /** Claude is still working on the newest turn. */
  running?: boolean;
} & Omit<ChatEventItemProps, 'item'>) {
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

  return (
    <MessageActionsContext value={context}>
      {placeTaskLists(groupChatTimeline(items)).map((item) =>
        item.kind === 'tasks' ? (
          <TaskListCard key={item.key} intro={item.intro} steps={item.steps} active={item.active} />
        ) : item.kind === 'edits' ? (
          <EditedFilesCard key={item.key} tools={item.tools} onOpenFile={onOpenFile} />
        ) : (
          <ChatEventItem
            key={item.key}
            item={item}
            onOpenFile={onOpenFile}
            projectId={projectId}
            pendingApprovals={pendingApprovals}
            submittingApproval={submittingApproval}
            onDecideApproval={onDecideApproval}
          />
        ),
      )}
    </MessageActionsContext>
  );
}
