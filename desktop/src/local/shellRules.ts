// Which shell commands only look at the project, and what "Always allow" covers in a chat.
// Anything this file does not fully understand counts as "ask": it must never guess.
import path from 'node:path';
import { isInside, isSensitive, resolvePath } from '../pc/paths';

export type Shell = 'bash' | 'powershell';
type Segment = string[];

const HARMLESS_REDIRECT: Record<Shell, RegExp> = {
  bash: /(?:\d|&)?>{1,2}\s*(?:&\d|\/dev\/null)(?=[\s;|&]|$)/y,
  powershell: /(?:\d|\*)?>{1,2}\s*(?:&\d|\$null)(?=[\s;|&]|$)/y,
};

/**
 * Splits a command into the programs it runs, or null when it uses anything beyond plain words,
 * quotes, chaining and throwing output away (variables, substitution, globs, files as output...).
 */
export function parseCommand(command: string, shell: Shell): Segment[] | null {
  const input = command.replace(/\r\n/g, '\n').trim();
  // PowerShell also takes typographic quotes and dashes for the plain ones.
  if (/[\r\0]/.test(input) || (shell === 'powershell' && /[\u2013-\u201f]|--%/.test(input))) return null;
  const segments: Segment[] = [];
  let words: string[] = [];
  let word: string | null = null;
  const endWord = () => {
    if (word !== null) words.push(word);
    word = null;
  };
  for (let i = 0; i < input.length; i++) {
    const c = input[i]!;
    if (c === "'" || c === '"') {
      const end = input.indexOf(c, i + 1);
      if (end < 0) return null;
      const quoted = input.slice(i + 1, end);
      if (c === '"' && (/[$`]/.test(quoted) || (shell === 'bash' && /\\(["\\\n]|$)/.test(quoted)))) return null;
      word = (word ?? '') + quoted;
      i = end;
      continue;
    }
    if (word === null || c === '>') {
      const redirect = HARMLESS_REDIRECT[shell];
      redirect.lastIndex = i;
      const found = redirect.exec(input);
      if (found) {
        endWord();
        i += found[0].length - 1;
        continue;
      }
    }
    if (c === ' ' || c === '\t') {
      endWord();
      continue;
    }
    const pair = input.slice(i, i + 2);
    if (pair === '&&' || pair === '||' || c === ';' || c === '|' || c === '\n') {
      endWord();
      if (words.length) segments.push(words);
      else if (c !== '\n') return null;
      words = [];
      if (pair === '&&' || pair === '||') i++;
      continue;
    }
    if (/[$`<>(){}[\]*?#&]/.test(c) || (shell === 'bash' && c === '\\') || (shell === 'powershell' && /[,@]/.test(c))) {
      return null;
    }
    word = (word ?? '') + c;
  }
  endWord();
  if (words.length) segments.push(words);
  return segments.length ? segments : null;
}

const VERSION_OF = new Set(['node', 'npm', 'npx', 'yarn', 'pnpm', 'python', 'python3', 'py', 'pip', 'git', 'go', 'cargo', 'dotnet', 'java', 'tsc']);
const READERS = new Set([
  'ls', 'dir', 'pwd', 'cat', 'head', 'tail', 'wc', 'grep', 'rg', 'find', 'stat', 'du', 'diff', 'cut', 'nl', 'tr',
  'basename', 'dirname', 'which', 'true', 'sleep',
]);
const CMDLETS = new Set(['get-childitem', 'gci', 'get-content', 'gc', 'type', 'select-string', 'sls', 'test-path', 'resolve-path', 'get-location', 'gl']);
const GIT_READS = new Set(['status', 'diff', 'log', 'show', 'rev-parse', 'ls-files', 'blame', 'describe', 'shortlog']);
// Git accepts shortened options, so these match from the first letters that can mean them.
const GIT_WRITES_OR_RUNS = /^--(o(u|=|$)|ext|textc|no-i)/;
const FIND_ACTS = /^-(delete|exec|execdir|ok|okdir|fprint.*|fls|follow|L|files0-from)$/;

const isFlag = (word: string) => word.startsWith('-') && word !== '-';

/** The words of a git command after options such as `-C folder`, or null when one of them is not plain. */
function gitWords(words: string[]): { rest: string[]; folders: string[] } | null {
  const folders: string[] = [];
  let i = 1;
  for (; i < words.length && words[i]!.startsWith('-'); i++) {
    if (words[i] === '--no-pager') continue;
    if (words[i] !== '-C' || !words[i + 1]) return null;
    folders.push(words[++i]!);
  }
  return { rest: words.slice(i), folders };
}

/** The words of a look-only command that may name files, or null when it can do more than look. */
function filesRead(words: string[], shell: Shell): string[] | null {
  const program = words[0]!.toLowerCase();
  const args = words.slice(1);
  if (args.length === 1 && VERSION_OF.has(program) && /^(--version|-v|-V)$/.test(args[0]!)) return [];
  if (program === 'echo') return [];
  if (program === 'git') {
    const git = gitWords(words);
    if (!git?.rest.length) return null;
    const [sub, ...rest] = git.rest as [string, ...string[]];
    if (rest.some((word) => GIT_WRITES_OR_RUNS.test(word))) return null;
    if (sub === 'branch' && rest.every((word) => /^(-a|-r|-v|-vv|--all|--list|--show-current)$/.test(word))) return git.folders;
    if (sub === 'remote' && rest.every((word) => word === '-v')) return git.folders;
    if (sub === 'stash' && rest.length === 1 && rest[0] === 'list') return git.folders;
    if (!GIT_READS.has(sub)) return null;
    // "HEAD:src/app.ts" names a file too.
    return [...git.folders, ...rest.map((word) => word.replace(/^(?![A-Za-z]:[\\/])[\w./@^~-]+:/, ''))];
  }
  if (program === 'sed') {
    return args[0] === '-n' && /^\d+(,(\d+|\$))?p$/.test(args[1] ?? '') ? args.slice(2) : null;
  }
  if (program === 'sort' || program === 'uniq') {
    // With a file name these can write one.
    return args.every((word) => /^-[a-zA-Z]+$/.test(word) && !/[oTS]/.test(word)) ? [] : null;
  }
  if (program === 'find' && args.some((word) => FIND_ACTS.test(word))) return null;
  if (program === 'rg' && args.some((word) => /^(--pre|--hostname|--search-zip|--follow|-[a-zA-Z]*[zL])/.test(word))) return null;
  if (program === 'grep' && args.some((word) => /^(--deref|-[a-zA-Z]*R)/.test(word))) return null;
  if (!READERS.has(program) && !(shell === 'powershell' && CMDLETS.has(program))) return null;
  if (program === 'grep' || program === 'rg') {
    // The first plain word is the text to look for, unless an option gives it.
    const given = args.some((word) => /^(--(reg|f)|-[a-zA-Z]*[ef])/.test(word));
    const pattern = given ? -1 : args.findIndex((word) => !isFlag(word));
    return args.filter((_, index) => index !== pattern);
  }
  return args;
}

/** The real location of a file a command names, or null when it is not an ordinary file of the project. */
function projectFile(word: string, folder: string, project: string, blocked: string[], shell: Shell): string | null {
  if (word.startsWith('~') || word.split(/[\\/]/).includes('..')) return null;
  if (/^[A-Za-z]:(?![\\/])/.test(word) || (shell === 'powershell' && (/^[\w.]{2,}:/.test(word) || word.includes('::')))) {
    return null;
  }
  let name = word;
  if (process.platform !== 'win32') {
    if (/^[A-Za-z]:/.test(word)) return null;
    // PowerShell takes both slashes everywhere, but here Node only knows "/".
    if (shell === 'powershell') name = name.replace(/\\/g, '/');
  }
  // Git Bash writes D:\folder as /d/folder.
  if (process.platform === 'win32' && shell === 'bash') name = name.replace(/^\/([a-zA-Z])(?=\/|$)/, '$1:/');
  if (/^[\\/]{2}/.test(name)) return null;
  try {
    const real = resolvePath(path.isAbsolute(name) ? name : path.resolve(folder, name), blocked);
    return isInside(real, project) && !isSensitive(real) ? real : null;
  } catch {
    return null;
  }
}

/** Which of the commands only look at ordinary files of the project. */
function lookOnly(segments: Segment[], shell: Shell, project: string, blocked: string[]): boolean[] {
  // After "cd", a name can belong to the new folder or, if that failed, to the old one.
  const folders = [project];
  return segments.map((words) => {
    if (/^(cd|set-location)$/i.test(words[0]!)) {
      const target = words.length === 2 ? projectFile(words[1]!, folders.at(-1)!, project, blocked, shell) : null;
      if (target) folders.push(target);
      return target !== null;
    }
    const files = filesRead(words, shell);
    if (!files) return false;
    return files.every((word) =>
      isFlag(word)
        ? !/[\\/~]/.test(word) && !(shell === 'powershell' && word.includes(':'))
        : folders.every((folder) => projectFile(word, folder, project, blocked, shell) !== null),
    );
  });
}

// Never covered by "Always allow": these delete, move, stop or send things.
const NEVER_ALWAYS =
  /\b(rm|del|erase|rd|rmdir|remove-item|ri|mv|move|move-item|unlink|shred|kill|pkill|taskkill|stop-process|curl|wget|iwr|irm|invoke-webrequest|invoke-restmethod|ssh|scp|rsync|clear-content|truncate|publish|upload|deploy|rebase|drop\s+(table|database|schema)|delete\s+from)\b|\s-delete\b/i;

const FIRST_WORD = new Set(['pytest', 'tsc', 'eslint', 'ruff', 'mypy', 'vitest', 'jest', 'prettier', 'mkdir', 'touch']);
const SECOND_WORD: Record<string, RegExp> = {
  git: /^(add|commit|fetch|switch)$/,
  npm: /^(test|start)$/,
  yarn: /^(test|build|lint|typecheck|start|dev)$/,
  pnpm: /^(test|build|lint|typecheck|start|dev)$/,
  npx: /^(tsc|eslint|vitest|jest|prettier|playwright)$/,
  dotnet: /^(build|test|run)$/,
  go: /^(build|test|vet|run)$/,
  cargo: /^(build|test|check|run|clippy|fmt)$/,
  mvn: /^(test|compile|package|verify)$/,
  gradle: /^(test|build)$/,
};

/** What a person agrees to with "Always allow": "npm test *" for well-known tools, else only this command. */
function ruleFor(words: string[]): string {
  const [program = '', second = '', third = ''] = words;
  if (FIRST_WORD.has(program)) return `${program} *`;
  if (SECOND_WORD[program]?.test(second)) return `${program} ${second} *`;
  if (/^(npm|yarn|pnpm)$/.test(program) && second === 'run' && /^[\w:.-]+$/.test(third)) return `${program} run ${third} *`;
  if (/^(python|python3|py)$/.test(program) && second === '-m' && /^(pytest|unittest|ruff|mypy)$/.test(third)) {
    return `${program} -m ${third} *`;
  }
  // Quotes are gone by now, so the words are joined in a way that cannot be mistaken for others.
  return words.map((word) => (/^[\w@%+=:,./\\-]+$/.test(word) ? word : JSON.stringify(word))).join(' ');
}

export interface ShellCheck {
  /** Nothing in the command can change anything or read outside the project. */
  lookOnly: boolean;
  /** Rules that would let this command run again without asking; empty when it always asks. */
  rules: string[];
}

export function checkShell(command: string, shell: Shell, project: string, blocked: string[]): ShellCheck {
  const text = command.trim();
  const always = !NEVER_ALWAYS.test(text);
  const segments = parseCommand(text, shell);
  if (!segments) return { lookOnly: false, rules: always ? [text] : [] };
  const safe = lookOnly(segments, shell, project, blocked);
  if (safe.every(Boolean)) return { lookOnly: true, rules: [] };
  return {
    lookOnly: false,
    rules: always ? [...new Set(segments.filter((_, i) => !safe[i]).map(ruleFor))] : [],
  };
}
