import { Check, ChevronDown } from 'lucide-react';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { useI18n } from '@/i18n';
import { type ChatMode, chatMode, chatModes, type ChatPlace } from './permissions';

export function ModeMenuItems({
  place,
  mode,
  onPick,
  align = 'end',
}: {
  place: ChatPlace;
  mode: ChatMode;
  onPick: (mode: ChatMode) => void;
  align?: 'start' | 'end';
}) {
  const { t } = useI18n();
  return (
    <DropdownMenuContent align={align} className="w-72">
      {chatModes(place).map((choice) => (
        <DropdownMenuItem key={choice} onSelect={() => choice !== mode && onPick(choice)}>
          <span className="min-w-0 flex-1">
            <span className="block">{t(`permissions.mode.${choice}`)}</span>
            <span className="block text-xs text-muted-foreground">{t(`permissions.mode.${choice}.hint`)}</span>
          </span>
          {choice === mode && <Check className="h-4 w-4 shrink-0" aria-label={t('permissions.current')} />}
        </DropdownMenuItem>
      ))}
    </DropdownMenuContent>
  );
}

/** How much Claude may do in this chat, in the message box. */
export function ModePicker({
  place,
  savedMode,
  disabled,
  onChangeMode,
}: {
  place: ChatPlace;
  savedMode: string | undefined;
  disabled?: boolean;
  onChangeMode: (mode: ChatMode) => void;
}) {
  const { t } = useI18n();
  const mode = chatMode(savedMode, place);
  const name = t(`permissions.mode.${mode}`);
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <button
          type="button"
          disabled={disabled}
          aria-label={t('permissions.mode', { mode: name })}
          className="inline-flex shrink-0 cursor-pointer items-center gap-1 rounded-lg px-2 py-1.5 text-xs font-medium text-foreground hover:bg-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:cursor-not-allowed disabled:opacity-50"
        >
          {name}
          <ChevronDown className="h-3.5 w-3.5 text-muted-foreground" aria-hidden="true" />
        </button>
      </DropdownMenuTrigger>
      <ModeMenuItems place={place} mode={mode} onPick={onChangeMode} align="start" />
    </DropdownMenu>
  );
}
