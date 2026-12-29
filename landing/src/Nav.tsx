import { useEffect, useRef, useState } from 'react'
import { type Content, type Lang, LANG_LABELS, LANGS, PATHS } from './content'
import { useCurrentSection } from './hooks'
import { DownloadButton, Logo } from './parts'

const SECTIONS = ['rules', 'schedule', 'pricing', 'faq'] as const
const SHORT: Record<Lang, string> = { en: 'EN', 'zh-CN': '简', 'zh-TW': '繁' }

export function Languages({ lang, label, short = false }: { lang: Lang; label: string; short?: boolean }) {
  return (
    <ul aria-label={label} className={`flex ${short ? 'gap-1' : 'flex-wrap gap-4'}`}>
      {LANGS.map((l) => (
        <li key={l}>
          <a href={PATHS[l]} hrefLang={l} lang={l} aria-label={short ? LANG_LABELS[l] : undefined} aria-current={l === lang ? 'page' : undefined}
            className="link caption-1 block rounded-md px-1 py-1 text-muted hover:text-ink aria-[current]:text-ink">
            {short ? SHORT[l] : LANG_LABELS[l]}
          </a>
        </li>
      ))}
    </ul>
  )
}

export function Nav({ t, lang }: { t: Content; lang: Lang }) {
  const [open, setOpen] = useState(false)
  const current = useCurrentSection([...SECTIONS])
  const toggle = useRef<HTMLButtonElement>(null)

  useEffect(() => {
    if (!open) return
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return
      setOpen(false)
      toggle.current?.focus()
    }
    document.body.style.overflow = 'hidden'
    window.addEventListener('keydown', onKey)
    return () => {
      document.body.style.overflow = ''
      window.removeEventListener('keydown', onKey)
    }
  }, [open])

  return (
    <header>
      <div id="menu" className="menu-panel fixed inset-0 z-40 flex flex-col justify-between px-6 pt-24 pb-10 lg:hidden" data-open={open} inert={!open}>
        <nav aria-label={t.nav.main}>
          <ul className="flex flex-col gap-4">
            {SECTIONS.map((id, i) => (
              <li key={id} className="menu-item" style={{ transitionDelay: open ? `${i * 60}ms` : '0ms' }}>
                <a href={`#${id}`} className="heading-4 link block rounded-md" onClick={() => setOpen(false)}>{t.nav[id]}</a>
              </li>
            ))}
          </ul>
        </nav>
        <div className="menu-item" style={{ transitionDelay: open ? '240ms' : '0ms' }}>
          <Languages lang={lang} label={t.nav.language} />
        </div>
      </div>
      <div className="fixed inset-x-0 top-4 z-50 flex justify-center px-4">
        <div className="nav-bar flex w-full items-center justify-between gap-6 rounded-2xl border border-line p-2 lg:w-auto">
          <a href={PATHS[lang]} className="link rounded-lg px-2 py-1"><Logo /></a>
          <nav aria-label={t.nav.main} className="hidden lg:block">
            <ul className="flex items-center gap-1">
              {SECTIONS.map((id) => (
                <li key={id}>
                  <a href={`#${id}`} aria-current={current === id ? 'true' : undefined}
                    className="link title-4 block rounded-lg px-3 py-2 text-muted hover:text-ink aria-[current]:bg-tint aria-[current]:text-ink">
                    {t.nav[id]}
                  </a>
                </li>
              ))}
            </ul>
          </nav>
          <div className="flex items-center gap-2">
            <div className="hidden lg:block"><Languages short lang={lang} label={t.nav.language} /></div>
            <DownloadButton t={t} small />
            <button ref={toggle} type="button" className="press grid size-10 place-items-center rounded-lg hover:bg-tint lg:hidden"
              aria-expanded={open} aria-controls="menu" aria-label={open ? t.nav.close : t.nav.open} onClick={() => setOpen(!open)}>
              <span aria-hidden className="burger" data-open={open}><span /><span /></span>
            </button>
          </div>
        </div>
      </div>
    </header>
  )
}
