import { Check, Copy, Pin, PinOff, Split, Square, Volume2 } from 'lucide-react';
import { type ComponentProps, type RefObject, useEffect, useRef, useState } from 'react';
import { useI18n } from '@/i18n';
import { cn, copyToClipboard, formatDateTime } from '@/lib/utils';
import type { SessionEventEnvelope } from '@/realtime/types';
import { useUiStore } from '@/stores/ui';
import { useMessageActionsContext } from './messageActions';
import { messageKey, messageLabel, readableText, timeAgo } from './messageText';
import { canReadAloud, readAloud, speakableText, stopReading, useSpeechStore } from './speech';

function TimeAgo({ iso }: { iso: string }) {
  const { locale } = useI18n();
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 60_000);
    return () => clearInterval(timer);
  }, []);
  return (
    <time dateTime={iso} title={formatDateTime(iso)} className="ml-1 text-xs">
      {timeAgo(iso, now, locale)}
    </time>
  );
}

function RowButton({ label, className, ...props }: { label: string } & ComponentProps<'button'>) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      className={cn(
        'flex h-7 w-7 cursor-pointer items-center justify-center rounded-md hover:bg-accent hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:pointer-events-none disabled:opacity-50',
        className,
      )}
      {...props}
    />
  );
}

/** The buttons under a finished reply: always there on the newest, on hover for older ones. */
export function ReplyActions({
  event,
  content,
  body,
  pinned,
  canPin,
  canFork,
}: {
  event: SessionEventEnvelope;
  content: string;
  /** The reply as shown, which is what gets copied and read. */
  body: RefObject<HTMLElement | null>;
  pinned: boolean;
  canPin: boolean;
  canFork: boolean;
}) {
  const { t, locale } = useI18n();
  const addToast = useUiStore((s) => s.addToast);
  const actions = useMessageActionsContext();
  const key = messageKey(event);
  const reading = useSpeechStore((s) => s.speaking === key);
  const [copied, setCopied] = useState(false);
  const copiedTimer = useRef<ReturnType<typeof setTimeout>>(undefined);

  // Leaving the chat stops the voice.
  useEffect(
    () => () => {
      clearTimeout(copiedTimer.current);
      stopReading(key);
    },
    [key],
  );

  const copy = async () => {
    if (!(await copyToClipboard(body.current ? readableText(body.current) : content))) {
      addToast({ title: t('message.copyFailed'), variant: 'error' });
      return;
    }
    setCopied(true);
    clearTimeout(copiedTimer.current);
    copiedTimer.current = setTimeout(() => setCopied(false), 1500);
  };

  const read = async () => {
    if (reading) {
      stopReading(key);
      return;
    }
    const result = await readAloud(key, body.current ? speakableText(body.current) : content, locale);
    if (result === 'ok') return;
    addToast({
      title: t(
        result === 'empty' ? 'message.readEmpty' : result === 'no-voice' ? 'message.readNoVoice' : 'message.readFailed',
      ),
      variant: result === 'failed' ? 'error' : 'warning',
    });
  };

  return (
    <div
      role="toolbar"
      aria-label={t('message.actions')}
      className={cn(
        '-ml-1.5 mt-1 flex items-center gap-0.5 text-muted-foreground transition-opacity',
        !reading &&
          actions.newestReply !== key &&
          'opacity-0 focus-within:opacity-100 group-hover/message:opacity-100 [@media(hover:none)]:opacity-100',
      )}
    >
      <RowButton label={copied ? t('message.copied') : t('message.copy')} onClick={() => void copy()}>
        {copied ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
      </RowButton>
      {canFork && (
        <RowButton label={t('message.fork')} disabled={actions.forking} onClick={() => actions.fork?.(event)}>
          <Split className="h-3.5 w-3.5 rotate-90" />
        </RowButton>
      )}
      {canPin && (
        <RowButton
          label={pinned ? t('message.unpin') : t('message.pin')}
          onClick={() => actions.togglePin?.(event, messageLabel(content))}
        >
          {pinned ? <PinOff className="h-3.5 w-3.5" /> : <Pin className="h-3.5 w-3.5 rotate-45" />}
        </RowButton>
      )}
      {canReadAloud() && (
        <RowButton
          label={reading ? t('message.readStop') : t('message.readAloud')}
          className={reading ? 'text-foreground' : undefined}
          onClick={() => void read()}
        >
          {reading ? <Square className="h-3 w-3 fill-current" /> : <Volume2 className="h-3.5 w-3.5" />}
        </RowButton>
      )}
      {event.created_at && <TimeAgo iso={event.created_at} />}
    </div>
  );
}
