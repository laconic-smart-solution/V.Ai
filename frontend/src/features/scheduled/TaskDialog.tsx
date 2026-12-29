import { FolderOpen } from 'lucide-react';
import { type FormEvent, type ReactNode, useId, useState } from 'react';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { SelectNative } from '@/components/ui/select-native';
import { Textarea } from '@/components/ui/textarea';
import { modelLabel, MODELS } from '@/features/chat/models';
import { chatMode, chatModes } from '@/features/chat/permissions';
import { useI18n } from '@/i18n';
import type { DesktopBridge, ScheduledTaskInput, TaskRepeat } from '@/platform/desktop';
import { weekdayName } from './when';

const REPEATS: TaskRepeat[] = ['manual', 'hourly', 'daily', 'weekdays', 'weekly'];

function Field({ label, children }: { label: string; children: (id: string) => ReactNode }) {
  const id = useId();
  return (
    <div className="space-y-1.5">
      <label htmlFor={id} className="text-xs font-medium text-foreground">
        {label}
      </label>
      {children(id)}
    </div>
  );
}

/** The form for a new or saved task. Mount it with a new key for each task. */
export function TaskDialog({
  start,
  editing,
  desktop,
  onClose,
  onSave,
}: {
  start: ScheduledTaskInput;
  editing: boolean;
  desktop: DesktopBridge;
  onClose: () => void;
  /** Returns what went wrong, or null when the task was saved. */
  onSave: (task: ScheduledTaskInput) => Promise<string | null>;
}) {
  const { t, locale } = useI18n();
  const [task, setTask] = useState(start);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const patch = (change: Partial<ScheduledTaskInput>) => setTask((current) => ({ ...current, ...change }));
  const ready = Boolean(task.name.trim() && task.prompt.trim() && task.folder && task.time);
  const models = MODELS.includes(task.model) ? MODELS : [task.model, ...MODELS];
  const mode = chatMode(task.permissionMode, 'local');

  const pickFolder = async () => {
    const picked = await desktop.localAgent?.pickFolder();
    if (picked?.ok) patch({ folder: picked.folder });
    else if (picked?.error) setError(picked.error);
  };

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (!ready || saving) return;
    setSaving(true);
    setError(await onSave(task).catch(() => t('scheduled.failed')));
    setSaving(false);
  };

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-h-[90vh] max-w-xl overflow-y-auto">
        <DialogHeader>
          <DialogTitle>{t(editing ? 'scheduled.edit' : 'scheduled.new')}</DialogTitle>
          <DialogDescription>{t('scheduled.formHint')}</DialogDescription>
        </DialogHeader>
        <form onSubmit={(event) => void submit(event)} className="space-y-4">
          <Field label={t('scheduled.name')}>
            {(id) => (
              <Input id={id} value={task.name} maxLength={80} onChange={(e) => patch({ name: e.target.value })} />
            )}
          </Field>
          <Field label={t('scheduled.prompt')}>
            {(id) => (
              <Textarea
                id={id}
                rows={5}
                value={task.prompt}
                maxLength={20_000}
                placeholder={t('scheduled.promptPlaceholder')}
                onChange={(e) => patch({ prompt: e.target.value })}
              />
            )}
          </Field>
          <Field label={t('scheduled.folder')}>
            {(id) => (
              <Button
                id={id}
                type="button"
                variant="outline"
                className="w-full justify-start gap-2 font-normal"
                title={task.folder || undefined}
                onClick={() => void pickFolder()}
              >
                <FolderOpen className="h-4 w-4 shrink-0" aria-hidden="true" />
                <span className="truncate">{task.folder || t('start.chooseFolder')}</span>
              </Button>
            )}
          </Field>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label={t('scheduled.repeat')}>
              {(id) => (
                <SelectNative
                  id={id}
                  value={task.repeat}
                  onChange={(e) => patch({ repeat: e.target.value as TaskRepeat })}
                >
                  {REPEATS.map((repeat) => (
                    <option key={repeat} value={repeat}>
                      {t(`scheduled.repeat.${repeat}`)}
                    </option>
                  ))}
                </SelectNative>
              )}
            </Field>
            {task.repeat === 'hourly' && (
              <Field label={t('scheduled.minute')}>
                {(id) => (
                  <SelectNative id={id} value={task.time.slice(3)} onChange={(e) => patch({ time: `00:${e.target.value}` })}>
                    {Array.from({ length: 60 }, (_, minute) => String(minute).padStart(2, '0')).map((minute) => (
                      <option key={minute} value={minute}>
                        :{minute}
                      </option>
                    ))}
                  </SelectNative>
                )}
              </Field>
            )}
            {task.repeat !== 'hourly' && task.repeat !== 'manual' && (
              <Field label={t('scheduled.time')}>
                {(id) => (
                  <Input id={id} type="time" className="dark:[color-scheme:dark]" value={task.time} onChange={(e) => patch({ time: e.target.value })} />
                )}
              </Field>
            )}
            {task.repeat === 'weekly' && (
              <Field label={t('scheduled.weekday')}>
                {(id) => (
                  <SelectNative
                    id={id}
                    value={task.weekday}
                    onChange={(e) => patch({ weekday: Number(e.target.value) })}
                  >
                    {[1, 2, 3, 4, 5, 6, 0].map((day) => (
                      <option key={day} value={day}>
                        {weekdayName(day, locale)}
                      </option>
                    ))}
                  </SelectNative>
                )}
              </Field>
            )}
            <Field label={t('scheduled.model')}>
              {(id) => (
                <SelectNative id={id} value={task.model} onChange={(e) => patch({ model: e.target.value })}>
                  {models.map((model) => (
                    <option key={model} value={model}>
                      {modelLabel(model)}
                    </option>
                  ))}
                </SelectNative>
              )}
            </Field>
            <Field label={t('scheduled.mode')}>
              {(id) => (
                <SelectNative
                  id={id}
                  value={mode}
                  onChange={(e) => patch({ permissionMode: chatMode(e.target.value, 'local') })}
                >
                  {chatModes('local').map((choice) => (
                    <option key={choice} value={choice}>
                      {t(`permissions.mode.${choice}`)}
                    </option>
                  ))}
                </SelectNative>
              )}
            </Field>
          </div>
          <p className={mode === 'auto' ? 'text-xs text-amber-600 dark:text-amber-400' : 'text-xs text-muted-foreground'}>
            {t(`scheduled.modeHint.${mode}`)}
          </p>
          {error && (
            <p role="alert" className="text-xs text-destructive">
              {error}
            </p>
          )}
          <DialogFooter>
            <Button type="button" variant="outline" onClick={onClose}>
              {t('scheduled.cancel')}
            </Button>
            <Button type="submit" disabled={!ready || saving}>
              {t('scheduled.save')}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
