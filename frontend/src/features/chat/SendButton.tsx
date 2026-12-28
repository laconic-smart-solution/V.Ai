import { ArrowUp, Square } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { useI18n } from '@/i18n';

/**
 * One round button, like Claude: it stops the reply while Claude works and the box is empty,
 * and sends otherwise. A message sent during a reply waits its turn.
 */
export function SendButton({
  running,
  hasDraft,
  disabled,
  stopping = false,
  onSend,
  onStop,
}: {
  running: boolean;
  hasDraft: boolean;
  /** Sending is not possible now. Stopping still is. */
  disabled: boolean;
  stopping?: boolean;
  onSend: () => void;
  onStop: () => void;
}) {
  const { t } = useI18n();
  const stop = running && (!hasDraft || disabled);
  const label = t(stop ? 'composer.stop' : 'composer.send');
  return (
    <Button
      type="button"
      size="icon"
      className="h-8 w-8 shrink-0 rounded-full"
      aria-label={label}
      title={label}
      disabled={stop ? stopping : disabled || !hasDraft}
      onClick={stop ? onStop : onSend}
    >
      {stop ? <Square className="h-3 w-3 fill-current" /> : <ArrowUp className="h-4 w-4" strokeWidth={2.5} />}
    </Button>
  );
}
