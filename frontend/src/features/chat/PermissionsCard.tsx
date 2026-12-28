import { Check, ChevronDown, ChevronRight } from 'lucide-react';
import { useEffect, useId, useMemo, useRef, useState } from 'react';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { useI18n } from '@/i18n';
import { cn } from '@/lib/utils';
import type { SessionEventEnvelope } from '@/realtime/types';
import {
  appRules,
  blockedActions,
  type ChatMode,
  chatMode,
  chatModes,
  type ChatPlace,
  type RuleOutcome,
} from './permissions';

const OUTCOMES: RuleOutcome[] = ['allow', 'ask', 'deny'];

function AppRules({ rules }: { rules: string[] }) {
  const { t } = useI18n();
  const [open, setOpen] = useState(false);
  const listId = useId();
  if (!rules.length) return <p className="py-2 text-muted-foreground">{t('permissions.noRules')}</p>;
  return (
    <div className="overflow-hidden rounded-lg border border-border">
      <button
        type="button"
        aria-expanded={open}
        aria-controls={listId}
        onClick={() => setOpen((value) => !value)}
        className="flex w-full cursor-pointer items-center gap-2 px-3 py-2 text-left hover:bg-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring"
      >
        <ChevronRight
          className={cn('h-3.5 w-3.5 shrink-0 text-muted-foreground transition-transform', open && 'rotate-90')}
          aria-hidden="true"
        />
        <span className="flex-1">{t('permissions.appRules')}</span>
        <span className="rounded-full bg-muted px-2 py-0.5 text-xs tabular-nums text-muted-foreground">
          {rules.length}
        </span>
      </button>
      {open && (
        <ul id={listId} className="max-h-64 overflow-y-auto border-t border-border py-1">
          {rules.map((rule) => (
            <li key={rule} className="break-all px-3 py-1 font-mono text-xs">
              {rule}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

/** What /permissions shows: how much Claude may do in this chat, and what it was stopped from doing. */
export function PermissionsCard({
  place,
  savedMode,
  events,
  onChangeMode,
  disabled,
}: {
  place: ChatPlace;
  savedMode: string | undefined;
  events: SessionEventEnvelope[];
  onChangeMode: (mode: ChatMode) => void;
  disabled?: boolean;
}) {
  const { t } = useI18n();
  const titleId = useId();
  const root = useRef<HTMLDivElement>(null);
  const mode = chatMode(savedMode, place);
  const blocked = useMemo(() => blockedActions(events), [events]);
  const [tab, setTab] = useState(blocked.length ? 'blocked' : 'allow');

  useEffect(() => {
    // Newer browsers return a promise here, which React would take for a clean-up function.
    void root.current?.scrollIntoView?.({ block: 'nearest' });
  }, []);

  return (
    <div ref={root} className="space-y-4">
      <div className="flex justify-end">
        <div className="rounded-2xl bg-secondary px-3.5 py-2 text-[15px] leading-6">/permissions</div>
      </div>
      <section aria-labelledby={titleId} className="rounded-xl border border-border bg-card p-4 text-sm">
        <h3 id={titleId} className="font-semibold">
          {t('permissions.title')}
        </h3>
        <div className="mt-1 flex items-center justify-between gap-3">
          <p className="text-muted-foreground">
            {t('permissions.mode', { mode: t(`permissions.mode.${mode}`) })}
          </p>
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <button
                type="button"
                disabled={disabled}
                className="inline-flex shrink-0 cursor-pointer items-center gap-1 rounded-lg border border-border px-2.5 py-1 text-xs font-medium hover:bg-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:cursor-not-allowed disabled:opacity-50"
              >
                {t('permissions.change')}
                <ChevronDown className="h-3.5 w-3.5 text-muted-foreground" aria-hidden="true" />
              </button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-72">
              {chatModes(place).map((choice) => (
                <DropdownMenuItem key={choice} onSelect={() => choice !== mode && onChangeMode(choice)}>
                  <span className="min-w-0 flex-1">
                    <span className="block">{t(`permissions.mode.${choice}`)}</span>
                    <span className="block text-xs text-muted-foreground">
                      {t(`permissions.mode.${choice}.hint`)}
                    </span>
                  </span>
                  {choice === mode && <Check className="h-4 w-4 shrink-0" aria-label={t('permissions.current')} />}
                </DropdownMenuItem>
              ))}
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
        <Tabs value={tab} onValueChange={setTab} className="mt-3">
          <TabsList className="max-w-full justify-start overflow-x-auto">
            <TabsTrigger value="blocked">{t('permissions.blocked')}</TabsTrigger>
            {OUTCOMES.map((outcome) => (
              <TabsTrigger key={outcome} value={outcome}>
                {t(`permissions.${outcome}`)}
              </TabsTrigger>
            ))}
          </TabsList>
          <TabsContent value="blocked" className="mt-3">
            {blocked.length ? (
              <ul className="max-h-64 divide-y divide-border overflow-y-auto rounded-lg border border-border">
                {blocked.map((item) => (
                  <li key={item.key} className="px-3 py-2">
                    <span className="line-clamp-2 break-all font-mono text-xs">{item.action}</span>
                    <span className="text-xs text-muted-foreground">
                      {item.reason ?? t(item.by === 'timeout' ? 'permissions.timedOut' : 'permissions.youDenied')}
                    </span>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="py-2 text-muted-foreground">{t('permissions.noneBlocked')}</p>
            )}
          </TabsContent>
          {OUTCOMES.map((outcome) => (
            <TabsContent key={outcome} value={outcome} className="mt-3 space-y-2">
              <p className="text-muted-foreground">{t(`permissions.${outcome}.hint`)}</p>
              <AppRules rules={appRules(place, mode, outcome)} />
            </TabsContent>
          ))}
        </Tabs>
      </section>
    </div>
  );
}
