import { useEffect, useState } from 'react';
import { FolderOpen, RotateCw } from 'lucide-react';
import { useI18n } from '@/i18n';
import { cn } from '@/lib/utils';
import { getDesktop } from '@/platform/desktop';
import { useNewWebsite } from '@/platform/useUpdateNews';
import { useUiStore } from '@/stores/ui';

const buttonClass = (collapsed: boolean) =>
  cn(
    'inline-flex items-center justify-center gap-1.5 rounded-lg bg-primary text-[12px] font-medium text-primary-foreground hover:opacity-90 disabled:opacity-80',
    collapsed ? 'h-8 w-8' : 'w-full px-2.5 py-1.5',
  );

/** In the browser: the site was updated while this tab was open. */
export function WebsiteUpdateButton({ collapsed = false }: { collapsed?: boolean }) {
  const { t } = useI18n();
  if (!useNewWebsite()) return null;
  return (
    <div className={cn('mb-1', collapsed && 'flex justify-center')}>
      <button
        type="button"
        title={t('update.refreshHint')}
        aria-label={t('update.refreshHint')}
        onClick={() => window.location.reload()}
        className={buttonClass(collapsed)}
      >
        <RotateCw aria-hidden="true" className="size-3.5" />
        {!collapsed && <span className="truncate">{t('update.refresh')}</span>}
      </button>
    </div>
  );
}

export function DesktopUpdateButton({ collapsed = false }: { collapsed?: boolean }) {
  const { t } = useI18n();
  const desktop = getDesktop();
  const updates = desktop?.updates;
  const [update, setUpdate] = useState<{ state: string; build: number } | null>(null);
  const [pending, setPending] = useState(false);
  const addToast = useUiStore((s) => s.addToast);

  useEffect(() => {
    if (!updates) return;
    let initial = true;
    const unsubscribe = updates.onStatus((next) => {
      initial = false;
      setUpdate(next);
    });
    void updates.status().then((next) => {
      if (initial) setUpdate(next);
    }).catch(() => {});
    return () => {
      initial = false;
      unsubscribe();
    };
  }, [updates]);

  if (!updates || (update?.state !== 'ready' && update?.state !== 'installing')) return null;
  const windows = desktop.platform === 'win32';
  const installing = windows && (pending || update.state === 'installing');
  const label = !windows ? t('update.show') : installing ? t('update.installing') : t('update.action');
  const hint = !windows ? label : installing ? t('update.installingHint') : t('update.readyHint', { build: update.build });

  async function apply() {
    if (!updates || pending) return;
    setPending(true);
    try {
      const result = await updates.apply();
      if (!result.ok) throw new Error(result.error);
    } catch (err) {
      addToast({ title: t('update.failed'), description: err instanceof Error ? err.message : undefined, variant: 'error' });
    } finally {
      setPending(false);
    }
  }

  return (
    <button
      type="button"
      disabled={pending || installing}
      title={hint}
      aria-label={hint}
      onClick={() => void apply()}
      className={buttonClass(collapsed)}
    >
      {windows ? (
        <RotateCw aria-hidden="true" className={installing ? 'size-3.5 animate-spin' : 'size-3.5'} />
      ) : (
        <FolderOpen aria-hidden="true" className="size-3.5" />
      )}
      {!collapsed && <span className="truncate">{label}</span>}
    </button>
  );
}
