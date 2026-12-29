import { FileText, type LucideIcon, FlaskConical, PackageSearch, ScanSearch } from 'lucide-react';
import type { MessageKey } from '@/i18n';
import type { TaskRepeat } from '@/platform/desktop';

export interface TaskTemplate {
  icon: LucideIcon;
  name: MessageKey;
  prompt: MessageKey;
  when: MessageKey;
  repeat: TaskRepeat;
  weekday: number;
}

/** Starting points for a new task. The form opens filled in, so everything can be changed first. */
export const TEMPLATES: TaskTemplate[] = [
  {
    icon: ScanSearch,
    name: 'scheduled.tpl.changes',
    prompt: 'scheduled.tpl.changesPrompt',
    when: 'scheduled.tpl.weekdayMornings',
    repeat: 'weekdays',
    weekday: 1,
  },
  {
    icon: FlaskConical,
    name: 'scheduled.tpl.tests',
    prompt: 'scheduled.tpl.testsPrompt',
    when: 'scheduled.tpl.mondays',
    repeat: 'weekly',
    weekday: 1,
  },
  {
    icon: PackageSearch,
    name: 'scheduled.tpl.packages',
    prompt: 'scheduled.tpl.packagesPrompt',
    when: 'scheduled.tpl.mondays',
    repeat: 'weekly',
    weekday: 1,
  },
  {
    icon: FileText,
    name: 'scheduled.tpl.notes',
    prompt: 'scheduled.tpl.notesPrompt',
    when: 'scheduled.tpl.fridays',
    repeat: 'weekly',
    weekday: 5,
  },
];
