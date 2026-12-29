import { Check, Hand, Prohibit } from '@phosphor-icons/react'
import { useState } from 'react'
import type { Content } from './content'

type State = 'run' | 'ask' | 'block'
const R: State = 'run', A: State = 'ask', B: State = 'block'

/** Ask, Plan and Auto on this computer. Copied from frontend/src/features/chat/permissionRules.json. */
const ROWS: { rule: string; text?: 'read' | 'edit'; states: [State, State, State] }[] = [
  { rule: 'Read', text: 'read', states: [R, R, R] },
  { rule: 'Edit', text: 'edit', states: [R, B, R] },
  { rule: 'git status', states: [R, B, R] },
  { rule: 'npm test', states: [A, B, R] },
  { rule: 'npm install', states: [A, B, R] },
  { rule: 'git push', states: [A, B, R] },
  { rule: 'rm', states: [A, B, R] },
  { rule: 'format c:', states: [B, B, B] },
  { rule: 'reg add', states: [B, B, B] },
]
const ICONS = { run: Check, ask: Hand, block: Prohibit }
const LOOK: Record<State, string> = { run: 'text-muted', ask: 'bg-accent text-navy', block: 'bg-white text-navy' }

export function Rules({ t }: { t: Content['rules'] }) {
  const [mode, setMode] = useState(0)
  return (
    <div className="grid gap-10 lg:grid-cols-[2fr_3fr] lg:gap-16">
      <fieldset className="flex flex-col gap-2">
        <legend className="sr-only">{t.legend}</legend>
        {t.modes.map((m, i) => (
          <label key={m.name} className="mode press cursor-pointer rounded-2xl border border-line p-4 hover:border-muted has-checked:border-accent has-checked:bg-tint">
            <input type="radio" name="mode" className="sr-only" checked={mode === i} onChange={() => setMode(i)} />
            <span className="title-3 block">{m.name}</span>
            <span className="body-6 mt-1 block text-muted">{m.hint}</span>
          </label>
        ))}
      </fieldset>
      <div>
        <ul className="divide-y divide-line border-y border-line" aria-live="polite">
          {ROWS.map((row) => {
            const state = row.states[mode]
            const Icon = ICONS[state]
            return (
              <li key={row.rule} className="flex items-center justify-between gap-4 py-2">
                {row.text ? <span className="body-6">{t[row.text]}</span> : <code className="body-6 font-mono">{row.rule}</code>}
                <span key={state} className={`flip caption-3 flex items-center gap-1 rounded-full px-2 py-1 ${LOOK[state]}`}>
                  <Icon aria-hidden weight="bold" /> {t.states[state]}
                </span>
              </li>
            )
          })}
        </ul>
        <p className="caption-2 mt-4 text-muted">{t.note}</p>
      </div>
    </div>
  )
}
