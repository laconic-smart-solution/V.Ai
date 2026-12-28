import { type KeyboardEvent, useId, useState } from 'react';
import type { MessageKey } from '@/i18n/messages';
import { SlashMenu } from './SlashMenu';

export interface SlashCommand {
  name: string;
  hint: MessageKey;
  run: () => void;
}

/** Commands typed as "/name" in the message box. They run in the app and are never sent to Claude. */
export function useSlashCommands(commands: SlashCommand[], prompt: string, setPrompt: (text: string) => void) {
  const listId = useId();
  const [active, setActive] = useState(0);
  const [closedAt, setClosedAt] = useState<string | null>(null);
  const [seen, setSeen] = useState(prompt);
  if (seen !== prompt) {
    setSeen(prompt);
    setActive(0);
    setClosedAt(null);
  }

  const typed = /^\/([\w-]*)$/.exec(prompt)?.[1]?.toLowerCase();
  const matches =
    typed === undefined || closedAt === prompt ? [] : commands.filter((command) => command.name.includes(typed));

  const run = (command: SlashCommand) => {
    setPrompt('');
    command.run();
  };

  return {
    /** Runs the command when the whole message is one. */
    runTyped: (text: string) => {
      const command = commands.find((item) => `/${item.name}` === text.trim().toLowerCase());
      if (command) run(command);
      return Boolean(command);
    },
    /** True when the menu used the key. */
    onKeyDown: (event: KeyboardEvent) => {
      if (!matches.length || event.nativeEvent.isComposing) return false;
      if (event.key === 'ArrowDown') setActive((active + 1) % matches.length);
      else if (event.key === 'ArrowUp') setActive((active + matches.length - 1) % matches.length);
      else if (event.key === 'Escape') setClosedAt(prompt);
      else if ((event.key === 'Enter' && !event.shiftKey) || (event.key === 'Tab' && !event.shiftKey))
        run(matches[active]!);
      else return false;
      event.preventDefault();
      return true;
    },
    inputProps: matches.length
      ? { 'aria-controls': listId, 'aria-activedescendant': `${listId}-${active}`, 'aria-autocomplete': 'list' as const }
      : {},
    menu: matches.length > 0 && (
      <SlashMenu
        id={listId}
        commands={matches}
        active={active}
        typed={typed ?? ''}
        onActive={setActive}
        onRun={run}
      />
    ),
  };
}
