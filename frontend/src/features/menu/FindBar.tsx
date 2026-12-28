import { ChevronDown, ChevronUp, X } from 'lucide-react';
import { useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import { Button } from '@/components/ui/button';
import { useI18n } from '@/i18n';
import { useFindStore } from './find';

export function FindBar() {
  const open = useFindStore((s) => s.open);
  // On the body, or the chat area would cover it: the menu lives in the sidebar.
  return open ? createPortal(<OpenFindBar />, document.body) : null;
}

function OpenFindBar() {
  const { t } = useI18n();
  const { query, count, index, asked, search, step, close, refresh } = useFindStore();
  const input = useRef<HTMLInputElement>(null);

  useEffect(() => input.current?.select(), [asked]);

  // Keep up with a reply being written, another chat being opened, or a panel changing.
  useEffect(() => {
    const main = document.querySelector('main');
    if (!main) return;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const observer = new MutationObserver(() => {
      clearTimeout(timer);
      timer = setTimeout(refresh, 200);
    });
    observer.observe(main, { childList: true, subtree: true, characterData: true });
    return () => {
      clearTimeout(timer);
      observer.disconnect();
    };
  }, [refresh]);
  useEffect(() => close, [close]);

  return (
    <div
      role="search"
      aria-label={t('menu.find')}
      className="fixed right-4 top-14 z-40 flex items-center gap-1 rounded-xl border border-border bg-popover p-1.5 pl-3 text-popover-foreground shadow-[0_16px_40px_-16px_rgb(0_0_0/0.5)]"
    >
      <input
        ref={input}
        value={query}
        onChange={(event) => search(event.target.value)}
        onKeyDown={(event) => {
          if (event.nativeEvent.isComposing) return;
          if (event.key === 'Enter') step(event.shiftKey ? -1 : 1);
          else if (event.key === 'Escape') close();
          else return;
          event.preventDefault();
          event.stopPropagation();
        }}
        aria-label={t('menu.find')}
        placeholder={t('menu.find')}
        className="h-7 w-52 bg-transparent text-sm focus:outline-none focus-visible:shadow-none focus-visible:outline-none"
      />
      <span aria-live="polite" className="min-w-14 text-right text-xs tabular-nums text-muted-foreground">
        {query && (count ? `${index + 1}/${count}` : t('menu.findNone'))}
      </span>
      <Button size="icon" variant="ghost" className="h-7 w-7" aria-label={t('menu.findPrevious')} disabled={!count} onClick={() => step(-1)}>
        <ChevronUp className="h-4 w-4" />
      </Button>
      <Button size="icon" variant="ghost" className="h-7 w-7" aria-label={t('menu.findNext')} disabled={!count} onClick={() => step(1)}>
        <ChevronDown className="h-4 w-4" />
      </Button>
      <Button size="icon" variant="ghost" className="h-7 w-7" aria-label={t('menu.findClose')} onClick={close}>
        <X className="h-4 w-4" />
      </Button>
    </div>
  );
}
