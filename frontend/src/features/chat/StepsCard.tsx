import { ChevronDown, ChevronRight, Loader2 } from 'lucide-react';
import { type ReactNode, useState } from 'react';
import { useI18n } from '@/i18n';
import { stepsSummary, type StepsItem, toolLabel } from './toolSteps';

/** "Ran 6 commands", with one row per step when opened. While Claude works it names the current step. */
export function StepsCard({
  item,
  active,
  renderStep,
}: {
  item: StepsItem;
  active: boolean;
  renderStep: (step: StepsItem['steps'][number]) => ReactNode;
}) {
  const { t } = useI18n();
  const [open, setOpen] = useState(false);
  const current = active ? item.tools.findLast((tool) => tool.status === 'running') : undefined;
  const Chevron = open ? ChevronDown : ChevronRight;
  return (
    <div>
      <button
        type="button"
        aria-expanded={open}
        onClick={() => setOpen((value) => !value)}
        className="flex max-w-full cursor-pointer items-center gap-1.5 rounded-md px-1 py-1 text-left text-sm text-muted-foreground hover:text-foreground focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring"
      >
        {current && (
          <Loader2 className="h-3.5 w-3.5 shrink-0 animate-spin motion-reduce:animate-none" aria-hidden="true" />
        )}
        <span className="truncate">{current ? toolLabel(current, true, t) : stepsSummary(item.tools, t)}</span>
        <Chevron className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
      </button>
      {open && (
        <ul className="mt-1.5 divide-y divide-border/60 rounded-xl border border-border/80">
          {item.steps.map((step) => (
            <li key={step.key}>{renderStep(step)}</li>
          ))}
        </ul>
      )}
    </div>
  );
}
