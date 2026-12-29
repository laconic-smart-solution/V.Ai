import { ArrowClockwise, CaretRight, Check, Desktop, FileCode, Paperclip, X } from '@phosphor-icons/react'
import { type ReactNode, useEffect, useRef, useState } from 'react'
import type { Content } from './content'

/** Where the recorded chat is. The visitor's answers move it on; `working` steps move on by themselves. */
type Step = 'askTest' | 'testing' | 'askPush' | 'pushing' | 'noTest' | 'noPush' | 'pushed'
const AFTER: Partial<Record<Step, Step>> = { testing: 'askPush', pushing: 'pushed' }

const OLD = 'const total = round(subtotal + tax) - discount'
const NEW = 'const total = round(subtotal - discount + tax)'

function Diff() {
  return (
    <div className="overflow-x-auto font-mono">
      <pre className="caption-5 w-max min-w-full">
        <code className="block px-3 py-0.5 text-app-muted">{'11  const tax = subtotal * order.taxRate'}</code>
        <code className="block bg-app-del px-3 py-0.5 text-app-del-ink">{`12  ${OLD}`}</code>
        <code className="block bg-app-add px-3 py-0.5 text-app-add-ink">{`12  ${NEW}`}</code>
        <code className="block px-3 py-0.5 text-app-muted">{'13  return { ...order, tax, total }'}</code>
      </pre>
    </div>
  )
}

export function Demo({ t }: { t: Content['demo'] }) {
  const [step, setStep] = useState<Step>('askTest')
  const [touched, setTouched] = useState(false)
  const log = useRef<HTMLDivElement>(null)

  useEffect(() => {
    const next = AFTER[step]
    if (!next) return
    const timer = setTimeout(() => setStep(next), 1400)
    return () => clearTimeout(timer)
  }, [step])

  // Only the chat scrolls. Before the first answer it stays at the top, so the page opens on the question.
  useEffect(() => {
    if (touched) log.current?.scrollTo({ top: log.current.scrollHeight, behavior: 'smooth' })
  }, [step, touched])

  const answer = (next: Step) => {
    setTouched(true)
    setStep(next)
  }
  const past = (...steps: Step[]) => steps.includes(step)
  const tested = past('askPush', 'pushing', 'noPush', 'pushed')
  const ended = past('noTest', 'noPush', 'pushed')

  const ask = (command: string, yes: Step, no: Step, risky = false) => (
    <div className="step rounded-2xl border border-app-line bg-app-card p-4" role="group" aria-label={t.command}>
      <p className="body-4">{t.command}</p>
      <code className="caption-5 mt-3 block overflow-x-auto rounded-lg bg-app-bg p-3 font-mono">{command}</code>
      {risky && <p className="caption-5 mt-3 text-app-warn">{t.risky}</p>}
      <div className="mt-3 flex justify-end gap-2">
        <button type="button" className="press button-sm rounded-lg px-3 py-2 hover:bg-app-line" onClick={() => answer(no)}>
          {t.deny}
        </button>
        <button type="button" className="press button-sm rounded-lg bg-accent px-3 py-2 text-navy hover:bg-accent-soft" onClick={() => answer(yes)}>
          {t.allow}
        </button>
      </div>
    </div>
  )
  const ran = (command: string, note: ReactNode) => (
    <p className="step caption-2 flex flex-wrap items-center gap-2 text-app-muted">
      <code className="caption-5 font-mono text-app-ink">{command}</code> {note}
    </p>
  )
  const working = <span className="working">{t.running}</span>
  const refused = <span className="flex items-center gap-1"><X aria-hidden /> {t.deny}</span>

  return (
    <div className="demo overflow-hidden rounded-2xl bg-app-bg text-app-ink" role="region" aria-label={t.label}>
      <div className="flex h-12 items-center justify-between gap-3 border-b border-app-line px-4">
        <p className="body-6 min-w-0 truncate">
          <span className="font-semibold">shop</span> <span className="text-app-muted">/ {t.session}</span>
        </p>
        <span className="caption-4 flex shrink-0 items-center gap-1 rounded-full bg-app-add px-2 py-0.5 text-app-add-ink">
          <Desktop aria-hidden /> {t.place}
        </span>
      </div>
      <div className="grid lg:grid-cols-[3fr_2fr]">
        <div className="flex h-176 min-w-0 flex-col lg:h-120 lg:border-r lg:border-app-line">
          <div ref={log} className="flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto p-4" aria-live="polite" tabIndex={0} aria-label={t.session}>
            <p className="body-6 max-w-[85%] self-end rounded-2xl bg-app-card px-4 py-2">{t.ask}</p>
            <p className="caption-2 flex items-center gap-1 text-app-muted">{t.read} <CaretRight aria-hidden /></p>
            <p className="body-6">{t.found}</p>
            <div className="lg:hidden">
              <p className="caption-5 mb-2 font-mono text-app-muted">src/invoice.ts</p>
              <div className="rounded-lg border border-app-line py-2"><Diff /></div>
            </div>
            <p className="caption-2 hidden items-center gap-2 text-app-muted lg:flex">
              {t.edited} <code className="caption-5 font-mono text-app-ink">src/invoice.ts</code>
              <span className="text-app-add-ink">+1</span> <span className="text-app-del-ink">−1</span>
            </p>

            {past('askTest') && ask('npm test', 'testing', 'noTest')}
            {past('testing') && ran('npm test', working)}
            {past('noTest') && ran('npm test', refused)}
            {past('noTest') && <p className="step body-6">{t.denyTest}</p>}
            {tested && ran('npm test', <span className="flex items-center gap-1 text-app-add-ink"><Check aria-hidden /> {t.passed}</span>)}
            {tested && <p className="step body-6">{t.ready}</p>}
            {past('askPush') && ask('git push origin fix/invoice-total', 'pushing', 'noPush', true)}
            {past('pushing') && ran('git push origin fix/invoice-total', working)}
            {past('noPush') && ran('git push origin fix/invoice-total', refused)}
            {past('noPush') && <p className="step body-6">{t.denyPush}</p>}
            {past('pushed') && ran('git push origin fix/invoice-total', <Check aria-hidden className="text-app-add-ink" />)}
            {past('pushed') && <p className="step body-6">{t.pushed}</p>}
            {ended && (
              <button type="button" className="press step button-sm flex items-center gap-2 self-start rounded-lg border border-app-line px-3 py-2 hover:bg-app-card" onClick={() => answer('askTest')}>
                <ArrowClockwise aria-hidden /> {t.replay}
              </button>
            )}
          </div>
          <div aria-hidden className="m-4 mt-0 rounded-2xl border border-app-line bg-app-card p-3">
            <p className="body-6 text-app-muted">{t.input}</p>
            <p className="caption-4 mt-3 flex items-center gap-4"><Paperclip /> <span>Sonnet 5.6</span> <span>{t.mode}</span></p>
          </div>
        </div>
        <div className="hidden min-w-0 lg:block">
          <p className="caption-1 flex items-center gap-2 border-b border-app-line px-4 py-3">
            <FileCode aria-hidden /> {t.changes} <span className="caption-5 font-mono text-app-muted">src/invoice.ts</span>
          </p>
          <div className="py-3"><Diff /></div>
        </div>
      </div>
    </div>
  )
}
