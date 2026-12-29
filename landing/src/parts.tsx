import { DownloadSimple } from '@phosphor-icons/react'
import type { ReactNode } from 'react'
import type { Content } from './content'
import { LINKS } from './links'

export function Logo() {
  return <img src="/logo.svg" alt="C2U" width={77} height={32} />
}

/** The folded ribbon from the logo, large, as the picture behind a section. */
export function Ribbon({ className }: { className: string }) {
  return <img src="/mark.svg" alt="" width={354} height={410} className={className} />
}

export function DownloadButton({ t, small = false }: { t: Content; small?: boolean }) {
  const look = `press inline-flex items-center gap-2 rounded-lg bg-accent px-3 py-2 text-navy whitespace-nowrap ${small ? 'button-sm' : 'button-md'}`
  const inside = <><DownloadSimple aria-hidden weight="bold" /> {t.cta}</>
  if (!LINKS.download) return <span className={`${look} cursor-not-allowed opacity-60`} aria-disabled="true" title={t.ctaMissing}>{inside}</span>
  return <a href={LINKS.download} className={`${look} hover:bg-accent-soft`}>{inside}</a>
}

export function Section({ id, title, body, children, className = '' }: { id?: string; title: string; body?: string; children: ReactNode; className?: string }) {
  return (
    <section id={id} className={`wrap scroll-mt-24 py-16 lg:py-24 ${className}`}>
      <div className="reveal mb-10 max-w-[680px] lg:mb-16">
        <h2 className="heading-2">{title}</h2>
        {body && <p className="body-3 mt-4 max-w-[560px] text-muted">{body}</p>}
      </div>
      <div className="reveal">{children}</div>
    </section>
  )
}
