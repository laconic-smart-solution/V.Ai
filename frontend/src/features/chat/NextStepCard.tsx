import { X } from 'lucide-react';
import { useEffect, useEffectEvent } from 'react';
import { Button } from '@/components/ui/button';
import { useI18n } from '@/i18n';
import type { NextStep } from './nextStep';

const MAC = typeof navigator !== 'undefined' && /Mac/i.test(navigator.userAgent);

/** Someone is writing something else, or a window is open on top. */
function isBusy(target: EventTarget | null): boolean {
  if (document.querySelector('[role="dialog"], [role="menu"], [role="alertdialog"]')) return true;
  if (!(target instanceof HTMLElement)) return false;
  if (target instanceof HTMLTextAreaElement || target instanceof HTMLInputElement) return target.value.trim() !== '';
  return target.isContentEditable;
}

/** Claude's question at the end of a reply, with buttons that send the answer. */
export function NextStepCard({
  step,
  onAnswer,
  onDismiss,
}: {
  step: NextStep;
  onAnswer: (answer: string) => void;
  onDismiss: () => void;
}) {
  const { t } = useI18n();
  const answerFirst = useEffectEvent((event: KeyboardEvent) => {
    if (event.key !== 'Enter' || !(event.ctrlKey || event.metaKey) || event.shiftKey || event.altKey) return;
    if (event.repeat || event.isComposing || isBusy(event.target)) return;
    event.preventDefault();
    event.stopPropagation();
    onAnswer(step.answers[0]!);
  });
  useEffect(() => {
    // Before the message box sees the key.
    const listen = (event: KeyboardEvent) => answerFirst(event);
    window.addEventListener('keydown', listen, true);
    return () => window.removeEventListener('keydown', listen, true);
  }, []);

  return (
    <section aria-label={t('nextStep.label')} className="rounded-2xl border border-border bg-card p-4 text-sm">
      <div className="flex items-start gap-3">
        <div className="min-w-0 flex-1 space-y-1.5 break-words">
          {step.recap && <p className="text-muted-foreground">{step.recap}</p>}
          <p className="font-medium text-foreground">{step.question}</p>
        </div>
        <button
          type="button"
          aria-label={t('nextStep.dismiss')}
          title={t('nextStep.dismiss')}
          onClick={onDismiss}
          className="-mr-1 -mt-1 shrink-0 cursor-pointer rounded-md p-1 text-muted-foreground hover:bg-accent hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          <X className="h-4 w-4" />
        </button>
      </div>
      <div className="mt-3 flex flex-wrap gap-2">
        {step.answers.map((answer, index) => (
          <Button
            key={answer}
            size="sm"
            variant={index === 0 ? 'default' : 'secondary'}
            className="h-auto min-h-8 max-w-full whitespace-normal"
            onClick={() => onAnswer(answer)}
          >
            {answer}
            {index === 0 && (
              <kbd aria-hidden="true" className="rounded border border-current/30 px-1 font-sans text-[10px] opacity-70">
                {MAC ? '⌘' : 'Ctrl'} ⏎
              </kbd>
            )}
          </Button>
        ))}
      </div>
    </section>
  );
}
