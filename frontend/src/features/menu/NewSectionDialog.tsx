import { type FormEvent, useState } from 'react';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { useI18n } from '@/i18n';
import { loadSessionPrefs, saveSessionPrefs } from '@/lib/sessionPrefs';

/** Makes a sidebar section and puts the open chat in it; the sidebar hides empty sections. */
export function NewSectionDialog({ userId, sessionId, onClose }: { userId: string; sessionId: string; onClose: () => void }) {
  const { t } = useI18n();
  const [name, setName] = useState('');
  const save = (event: FormEvent) => {
    event.preventDefault();
    const section = name.trim();
    if (!section) return;
    const prefs = loadSessionPrefs(userId);
    saveSessionPrefs(userId, {
      ...prefs,
      sections: prefs.sections.includes(section) ? prefs.sections : [...prefs.sections, section],
      sectionOf: { ...prefs.sectionOf, [sessionId]: section },
    });
    onClose();
  };
  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent aria-describedby={undefined}>
        <DialogHeader>
          <DialogTitle>{t('session.sectionTitle')}</DialogTitle>
        </DialogHeader>
        <form onSubmit={save} className="space-y-4">
          <Input
            aria-label={t('session.sectionTitle')}
            value={name}
            onChange={(event) => setName(event.target.value)}
            maxLength={80}
          />
          <p className="text-xs text-muted-foreground">{t('menu.sectionHint')}</p>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={onClose}>
              {t('session.cancel')}
            </Button>
            <Button type="submit" disabled={!name.trim()}>
              {t('session.sectionSave')}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
