import { CaretDown, Check, GlobeSimple } from '@phosphor-icons/react'
import { useEffect, useRef, useState } from 'react'
import { type Lang, LANG_LABELS, LANGS, PATHS } from './content'

/** Select box for the page language. The options are links, because each language is its own page. */
export function LanguageSelect({ lang, label }: { lang: Lang; label: string }) {
  const [open, setOpen] = useState(false)
  const box = useRef<HTMLDivElement>(null)
  const button = useRef<HTMLButtonElement>(null)
  const options = () => [...(box.current?.querySelectorAll('a') ?? [])]

  useEffect(() => {
    if (!open) return
    const onPress = (e: PointerEvent) => {
      if (!box.current?.contains(e.target as Node)) setOpen(false)
    }
    document.addEventListener('pointerdown', onPress)
    return () => document.removeEventListener('pointerdown', onPress)
  }, [open])

  const onKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'Escape' && open) {
      setOpen(false)
      button.current?.focus()
    }
    if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return
    e.preventDefault()
    const links = options()
    const at = links.indexOf(document.activeElement as HTMLAnchorElement)
    const next = at < 0 ? LANGS.indexOf(lang) : (at + (e.key === 'ArrowDown' ? 1 : -1) + links.length) % links.length
    setOpen(true)
    // The closed list cannot take focus, so wait until it is shown.
    requestAnimationFrame(() => links[next]?.focus())
  }

  return (
    <div ref={box} className="relative" onKeyDown={onKeyDown}
      onBlur={(e) => { if (e.relatedTarget && !e.currentTarget.contains(e.relatedTarget)) setOpen(false) }}>
      <button ref={button} type="button" onClick={() => setOpen(!open)} aria-expanded={open} aria-controls="languages"
        aria-label={`${label}: ${LANG_LABELS[lang]}`}
        className="press title-4 flex items-center gap-2 rounded-lg border border-line px-3 py-2 whitespace-nowrap hover:border-muted aria-expanded:border-accent">
        <GlobeSimple aria-hidden size={16} className="text-muted" />
        {LANG_LABELS[lang]}
        <CaretDown aria-hidden size={12} weight="bold" className="select-caret text-muted" />
      </button>
      <ul id="languages" aria-label={label} data-open={open} className="select-list absolute top-full right-0 mt-2 min-w-40 rounded-2xl border border-line bg-tint p-2">
        {LANGS.map((l) => (
          <li key={l}>
            <a href={PATHS[l]} hrefLang={l} lang={l} aria-current={l === lang ? 'page' : undefined}
              className="link title-4 flex items-center justify-between gap-4 rounded-lg px-3 py-2 whitespace-nowrap text-muted hover:bg-line hover:text-ink aria-[current]:text-ink">
              {LANG_LABELS[l]}
              {l === lang && <Check aria-hidden size={16} weight="bold" className="text-accent" />}
            </a>
          </li>
        ))}
      </ul>
    </div>
  )
}
