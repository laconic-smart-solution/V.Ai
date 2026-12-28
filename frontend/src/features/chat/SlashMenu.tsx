import { useI18n } from '@/i18n';
import { cn } from '@/lib/utils';
import type { SlashCommand } from './useSlashCommands';

function Matched({ name, typed }: { name: string; typed: string }) {
  const at = name.indexOf(typed);
  if (!typed || at < 0) return name;
  return (
    <>
      {name.slice(0, at)}
      <strong className="font-bold">{typed}</strong>
      {name.slice(at + typed.length)}
    </>
  );
}

export function SlashMenu({
  id,
  commands,
  active,
  typed,
  onActive,
  onRun,
}: {
  id: string;
  commands: SlashCommand[];
  active: number;
  typed: string;
  onActive: (index: number) => void;
  onRun: (command: SlashCommand) => void;
}) {
  const { t } = useI18n();
  return (
    <div className="absolute bottom-full left-0 z-20 mb-2 w-72 max-w-full rounded-xl border border-border bg-popover p-1 text-sm text-popover-foreground shadow-[0_16px_40px_-16px_rgb(0_0_0/0.5)]">
      <div className="px-2 py-1 text-xs text-muted-foreground" aria-hidden="true">
        {t('slash.commands')}
      </div>
      <ul id={id} role="listbox" aria-label={t('slash.commands')}>
        {commands.map((command, index) => (
          // eslint-disable-next-line jsx-a11y/click-events-have-key-events -- the keys are handled in the message box, which keeps the focus
          <li
            key={command.name}
            id={`${id}-${index}`}
            role="option"
            aria-selected={index === active}
            onMouseDown={(event) => event.preventDefault()}
            onMouseMove={() => onActive(index)}
            onClick={() => onRun(command)}
            className={cn(
              'relative cursor-pointer rounded-lg px-2 py-1.5',
              index === active && 'bg-primary text-primary-foreground',
            )}
          >
            <Matched name={command.name} typed={typed} />
            {index === active && (
              <span className="absolute left-full top-0 ml-3 w-max max-w-56 rounded-lg border border-border bg-popover px-2.5 py-1.5 text-xs text-popover-foreground shadow-md max-sm:hidden">
                {t(command.hint)}
              </span>
            )}
          </li>
        ))}
      </ul>
    </div>
  );
}
