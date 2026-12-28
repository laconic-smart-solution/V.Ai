import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { useI18n } from '@/i18n';
import { flattenMenu, type MenuGroup } from './AppMenu';
import { keysLabel } from './shortcuts';

export function ShortcutsDialog({ groups, onClose }: { groups: MenuGroup[]; onClose: () => void }) {
  const { t } = useI18n();
  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent aria-describedby={undefined} className="max-w-xl">
        <DialogHeader>
          <DialogTitle>{t('menu.shortcuts')}</DialogTitle>
        </DialogHeader>
        {groups.map((group) => {
          const items = flattenMenu(group.items).filter((item) => item.keys || item.hint);
          if (items.length === 0) return null;
          return (
            <section key={group.label}>
              <h3 className="mb-1 text-xs font-medium text-muted-foreground">{group.label}</h3>
              <ul>
                {items.map((item) => (
                  <li key={item.id} className="flex items-center justify-between gap-4 py-1 text-sm">
                    <span>{item.label.replace(/…$/, '')}</span>
                    <kbd className="rounded-md border border-border bg-muted px-1.5 py-0.5 font-sans text-xs text-muted-foreground">
                      {item.hint ?? keysLabel(item.keys!)}
                    </kbd>
                  </li>
                ))}
              </ul>
            </section>
          );
        })}
      </DialogContent>
    </Dialog>
  );
}
