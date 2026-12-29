import { Search, Settings, SlidersHorizontal } from 'lucide-react';
import { useMemo, useState, type ReactNode } from 'react';
import {
  Dialog,
  DialogContent,
  DialogTitle,
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { useI18n } from '@/i18n';
import { cn } from '@/lib/utils';
import { useSettingsStore } from '@/stores/settings';
import { useUiStore, type Locale, type ThemeMode } from '@/stores/ui';

type Page = 'general';

function Row({
  title,
  hint,
  children,
}: {
  title: string;
  hint?: string;
  children: ReactNode;
}) {
  return (
    <div className="flex items-center justify-between gap-4 border-b border-border py-3">
      <div className="min-w-0">
        <div className="text-sm text-foreground">{title}</div>
        {hint && <div className="mt-0.5 text-xs text-muted-foreground">{hint}</div>}
      </div>
      <div className="shrink-0">{children}</div>
    </div>
  );
}

export function SettingsDialog({
  open,
  onOpenChange,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const { t, locale, setLocale } = useI18n();
  const theme = useUiStore((s) => s.theme);
  const setTheme = useUiStore((s) => s.setTheme);
  const settings = useSettingsStore();
  const [page, setPage] = useState<Page>('general');
  const [query, setQuery] = useState('');
  const pages = useMemo(
    () =>
      [
        { id: 'general' as const, label: t('settings.general'), icon: SlidersHorizontal },
      ].filter((item) => item.label.toLowerCase().includes(query.trim().toLowerCase()) || !query.trim()),
    [query, t],
  );

  return (
    <Dialog
      open={open}
      onOpenChange={onOpenChange}
    >
      <DialogContent className="flex h-[min(720px,90vh)] max-w-3xl gap-0 overflow-hidden p-0" hideClose={false}>
        <DialogTitle className="sr-only">{t('settings.title')}</DialogTitle>
        <aside className="flex w-52 shrink-0 flex-col border-r border-border bg-muted/40 p-3">
          <div className="relative mb-3">
            <Search className="pointer-events-none absolute left-2 top-2 h-3.5 w-3.5 text-muted-foreground" />
            <Input
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder={t('settings.search')}
              className="h-8 pl-7 text-xs"
            />
          </div>
          <nav className="space-y-0.5">
            {pages.map((item) => {
              const Icon = item.icon;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setPage(item.id)}
                  className={cn(
                    'flex h-8 w-full items-center gap-2 rounded-lg px-2 text-left text-[13px]',
                    page === item.id ? 'bg-accent text-foreground' : 'text-muted-foreground hover:bg-accent',
                  )}
                >
                  <Icon className="h-4 w-4" />
                  {item.label}
                </button>
              );
            })}
          </nav>
        </aside>
        <div className="min-w-0 flex-1 overflow-y-auto px-6 py-5">
          {page === 'general' && (
            <>
              <h2 className="mb-2 text-base font-medium">{t('settings.general')}</h2>
              <Row title={t('settings.theme')}>
                <select
                  className="h-8 rounded-md border border-border bg-background px-2 text-xs"
                  value={theme}
                  onChange={(event) => setTheme(event.target.value as ThemeMode)}
                >
                  <option value="system">{t('settings.system')}</option>
                  <option value="light">{t('settings.light')}</option>
                  <option value="dark">{t('settings.dark')}</option>
                </select>
              </Row>
              <Row title={t('language')}>
                <select
                  className="h-8 rounded-md border border-border bg-background px-2 text-xs"
                  value={locale}
                  onChange={(event) => setLocale(event.target.value as Locale)}
                >
                  <option value="en">English</option>
                  <option value="zh-CN">简体中文</option>
                  <option value="zh-TW">繁體中文</option>
                </select>
              </Row>
              <Row title={t('settings.interfaceFont')}>
                <select
                  className="h-8 rounded-md border border-border bg-background px-2 text-xs"
                  value={settings.interfaceFont}
                  onChange={(event) => settings.update({ interfaceFont: event.target.value === 'system' ? 'system' : 'default' })}
                >
                  <option value="default">{t('settings.default')}</option>
                  <option value="system">{t('settings.system')}</option>
                </select>
              </Row>
              <Row title={t('settings.zoom')}>
                <select
                  className="h-8 rounded-md border border-border bg-background px-2 text-xs"
                  value={settings.zoom}
                  onChange={(event) => settings.update({ zoom: Number(event.target.value) })}
                >
                  {[80, 90, 100, 110, 125, 150].map((value) => (
                    <option key={value} value={value}>
                      {value}%
                    </option>
                  ))}
                </select>
              </Row>
              <Row title={t('settings.motion')}>
                <select
                  className="h-8 rounded-md border border-border bg-background px-2 text-xs"
                  value={settings.motion}
                  onChange={(event) => settings.update({ motion: event.target.value === 'reduced' ? 'reduced' : 'system' })}
                >
                  <option value="system">{t('settings.system')}</option>
                  <option value="reduced">{t('settings.reduced')}</option>
                </select>
              </Row>
              <Row title={t('settings.contrast')}>
                <select
                  className="h-8 rounded-md border border-border bg-background px-2 text-xs"
                  value={settings.contrast}
                  onChange={(event) => settings.update({ contrast: event.target.value === 'more' ? 'more' : 'system' })}
                >
                  <option value="system">{t('settings.system')}</option>
                  <option value="more">{t('settings.more')}</option>
                </select>
              </Row>
            </>
          )}
          <div className="mt-6 flex items-center gap-2 text-xs text-muted-foreground">
            <Settings className="h-3.5 w-3.5" />
            {t('settings.title')}
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}
