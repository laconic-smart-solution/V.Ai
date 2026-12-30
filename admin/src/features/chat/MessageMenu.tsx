import { Bookmark, BookmarkX, Copy, FileText, GitFork, Link, MessageSquareQuote, TextSelect } from 'lucide-react';
import { type KeyboardEvent, type MouseEvent, type PointerEvent, type ReactNode, useRef, useState } from 'react';
import {
  ContextMenu,
  ContextMenuContent,
  ContextMenuItem,
  ContextMenuSeparator,
  ContextMenuTrigger,
} from '@/components/ui/context-menu';
import { type MessageKey, useI18n } from '@/i18n';
import { cn, copyToClipboard } from '@/lib/utils';
import type { SessionEventEnvelope } from '@/realtime/types';
import { useUiStore } from '@/stores/ui';
import { useMessageActionsContext } from './messageActions';
import { messageKey, messageLabel, readableText } from './messageText';
import { ReplyActions } from './ReplyActions';

const NATIVE_MENU = 'img, input, textarea, select, [contenteditable]';

/** The browser's own menu stays on images and inputs. */
function wantsNativeMenu(event: MouseEvent<HTMLElement>): boolean {
  return event.target instanceof Element && Boolean(event.target.closest(NATIVE_MENU));
}

/** The selected text and the web link under the mouse. The desktop app has no menu of its own for them. */
function pickedAt(event: MouseEvent<HTMLElement>): { text: string; link: string } {
  const selection = window.getSelection();
  const selected = selection && !selection.isCollapsed && selection.getRangeAt(0).intersectsNode(event.currentTarget);
  const href = event.target instanceof Element ? event.target.closest('a')?.getAttribute('href') : null;
  return {
    text: selected ? selection.toString().trim() : '',
    link: href && /^(https?:|mailto:)/i.test(href) ? href : '',
  };
}

export function MessageMenu({
  event,
  content,
  className,
  children,
}: {
  event: SessionEventEnvelope;
  /** The original Markdown (or the prompt as typed). */
  content: string;
  className?: string;
  children: ReactNode;
}) {
  const { t } = useI18n();
  const addToast = useUiStore((s) => s.addToast);
  const actions = useMessageActionsContext();
  const body = useRef<HTMLDivElement>(null);
  const touch = useRef(false);
  const focusComposer = useRef(false);
  const [picked, setPicked] = useState({ text: '', link: '' });

  const fromUser = event.type === 'user_message';
  const key = messageKey(event);
  const pinned = actions.pinned?.has(key) ?? false;
  // A sub-agent's messages are not part of the main conversation.
  const main = !event.data.parent_tool_use_id;
  const hasText = Boolean(content.trim());
  const canAttach = hasText && Boolean(actions.attach);
  const canPin = main && Boolean(actions.togglePin);
  const canFork = main && Boolean(actions.fork) && (fromUser || Boolean(event.data.message_id));

  if (!hasText && !canPin && !canFork) return <div className={className}>{children}</div>;

  const copy = async (text: string, done: MessageKey = 'message.copied') => {
    const ok = await copyToClipboard(text);
    addToast({
      title: ok ? t(done) : t('message.copyFailed'),
      variant: ok ? 'success' : 'error',
    });
  };

  const onContextMenuCapture = (e: MouseEvent<HTMLDivElement>) => {
    // A long press on a phone selects text, so it is left alone.
    if (touch.current || wantsNativeMenu(e)) e.stopPropagation();
    else setPicked(pickedAt(e));
  };

  const onPointerDownCapture = (e: PointerEvent<HTMLDivElement>) => {
    touch.current = e.pointerType === 'touch';
    if (touch.current) e.stopPropagation();
  };

  // One Tab stop for the whole transcript; the arrow keys move between messages.
  const onKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    touch.current = false;
    if (e.target !== e.currentTarget || (e.key !== 'ArrowUp' && e.key !== 'ArrowDown')) return;
    if (!e.currentTarget.matches(':focus-visible')) return;
    const all = Array.from(document.querySelectorAll<HTMLElement>('[data-message-key]'));
    const next = all[all.indexOf(e.currentTarget) + (e.key === 'ArrowUp' ? -1 : 1)];
    if (!next) return;
    e.preventDefault();
    next.focus();
  };

  return (
    <ContextMenu>
      <ContextMenuTrigger asChild>
        {/* eslint-disable-next-line jsx-a11y/no-noninteractive-element-interactions -- opens the menu; arrow keys move between messages */}
        <div
          role="group"
          aria-label={fromUser ? t('message.fromYou') : t('message.fromClaude')}
          data-message-key={key}
          tabIndex={actions.tabStop === key ? 0 : -1}
          onContextMenuCapture={onContextMenuCapture}
          onPointerDownCapture={onPointerDownCapture}
          onKeyDown={onKeyDown}
          className={cn(
            'group/message rounded-lg outline-none transition-colors focus-visible:ring-2 focus-visible:ring-ring data-[flash]:bg-accent data-[state=open]:bg-accent/40',
            className,
          )}
        >
          {pinned && (
            <div
              className={cn(
                'mb-1 flex items-center gap-1 text-[11px] font-medium text-primary',
                fromUser && 'justify-end',
              )}
            >
              <Bookmark className="h-3 w-3 fill-current" aria-hidden="true" />
              {t('message.chapter')}
            </div>
          )}
          <div ref={body}>{children}</div>
          {hasText && !fromUser && actions.replies?.has(key) && (
            <ReplyActions
              event={event}
              content={content}
              body={body}
              pinned={pinned}
              canPin={canPin}
              canFork={canFork}
            />
          )}
        </div>
      </ContextMenuTrigger>
      <ContextMenuContent
        aria-label={t('message.actions')}
        onCloseAutoFocus={(e) => {
          if (!focusComposer.current) return;
          focusComposer.current = false;
          e.preventDefault();
          actions.focusComposer?.();
        }}
      >
        {picked.text && (
          <ContextMenuItem onSelect={() => void copy(picked.text, 'message.textCopied')}>
            <TextSelect className="h-4 w-4" />
            {t('message.copySelection')}
          </ContextMenuItem>
        )}
        {picked.link && (
          <ContextMenuItem onSelect={() => void copy(picked.link, 'message.textCopied')}>
            <Link className="h-4 w-4" />
            {t('message.copyLink')}
          </ContextMenuItem>
        )}
        {hasText && (
          <>
            <ContextMenuItem
              onSelect={() => void copy(fromUser || !body.current ? content : readableText(body.current))}
            >
              <Copy className="h-4 w-4" />
              {t('message.copy')}
            </ContextMenuItem>
            <ContextMenuItem onSelect={() => void copy(content)}>
              <FileText className="h-4 w-4" />
              {t('message.copyMarkdown')}
            </ContextMenuItem>
          </>
        )}
        {hasText && (canAttach || canPin) && <ContextMenuSeparator />}
        {canAttach && (
          <ContextMenuItem
            onSelect={() => {
              focusComposer.current = true;
              actions.attach?.(content);
            }}
          >
            <MessageSquareQuote className="h-4 w-4" />
            {t('message.attach')}
          </ContextMenuItem>
        )}
        {canPin && (
          <ContextMenuItem
            onSelect={() => actions.togglePin?.(event, messageLabel(content) || t('message.attachmentOnly'))}
          >
            {pinned ? <BookmarkX className="h-4 w-4" /> : <Bookmark className="h-4 w-4" />}
            {pinned ? t('message.unpin') : t('message.pin')}
          </ContextMenuItem>
        )}
        {canFork && (
          <>
            {(hasText || canPin) && <ContextMenuSeparator />}
            <ContextMenuItem
              className="items-start"
              disabled={actions.forking}
              onSelect={() => actions.fork?.(event)}
            >
              <GitFork className="mt-0.5 h-4 w-4" />
              <span>
                {t('message.fork')}
                <span className="block text-xs text-muted-foreground">{t('message.forkHint')}</span>
              </span>
            </ContextMenuItem>
          </>
        )}
      </ContextMenuContent>
    </ContextMenu>
  );
}
