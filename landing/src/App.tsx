import { ArrowRight, CaretDown, Check, Cloud, Cpu, Desktop, GitBranch, ImageSquare, PencilSimpleLine, PuzzlePiece, TerminalWindow } from '@phosphor-icons/react'
import { useRef } from 'react'
import { type Content, CONTENT, type Lang, PATHS } from './content'
import { Demo } from './Demo'
import { usePrices, useReveals, useWordsRead } from './hooks'
import { LINKS } from './links'
import { Languages, Nav } from './Nav'
import { DownloadButton, Logo, Ribbon, Section } from './parts'
import { Rules } from './Rules'

const TOOL_ICONS = [PencilSimpleLine, TerminalWindow, GitBranch, ImageSquare, PuzzlePiece, Cpu]

function Hero({ t }: { t: Content }) {
  return (
    <section className="pt-24 lg:pt-32">
      <div className="wrap grid gap-6 pb-10 lg:grid-cols-[680px_1fr] lg:items-end lg:gap-12 lg:pb-12">
        <h1 className="heading-1 hero-title max-w-[680px]">
          {t.hero.title.map((line) => <span key={line} className="block">{line}</span>)}
        </h1>
        <div className="max-w-[680px]">
          <p className="body-3 text-muted">{t.hero.body}</p>
          <div className="mt-6 flex flex-wrap items-center gap-4">
            <DownloadButton t={t} />
            {LINKS.app && <a href={LINKS.app} className="link body-5 rounded-md underline decoration-line underline-offset-4 hover:decoration-ink">{t.hero.browser}</a>}
          </div>
        </div>
      </div>
      <div className="px-2 lg:px-6">
        <div className="stage relative mx-auto max-w-[1360px] overflow-hidden rounded-3xl px-2 py-16 lg:px-24 lg:py-24">
          <Ribbon className="stage-mark" />
          <div className="relative"><Demo t={t.demo} /></div>
        </div>
        <div className="caption-2 wrap mt-4 flex flex-col justify-between gap-2 text-muted lg:flex-row">
          <p>{t.hero.proof}</p>
          <p>{t.demo.hint} {t.demo.sample}</p>
        </div>
      </div>
    </section>
  )
}

function Shift({ t }: { t: Content['shift'] }) {
  return (
    <Section title={t.title}>
      <div className="grid gap-10 lg:grid-cols-2 lg:gap-16">
        <div>
          <h3 className="title-3 text-muted">{t.before}</h3>
          <ol className="mt-4 divide-y divide-line border-y border-line">
            {t.beforeItems.map((item) => <li key={item} className="title-1 py-4 text-muted line-through decoration-1">{item}</li>)}
          </ol>
        </div>
        <div>
          <h3 className="title-3">{t.after}</h3>
          <ol className="mt-4 divide-y divide-line border-y border-line">
            {t.afterItems.map((item) => (
              <li key={item} className="title-1 flex items-center justify-between gap-4 py-4">
                {item} <Check aria-hidden weight="bold" className="shrink-0 text-accent" />
              </li>
            ))}
          </ol>
        </div>
      </div>
    </Section>
  )
}

function Tagline({ text, lang }: { text: string; lang: Lang }) {
  const box = useRef<HTMLParagraphElement>(null)
  // Chinese has no spaces, so it lights up by phrase, two characters at a time.
  const words = lang === 'en' ? text.split(' ').map((w) => `${w} `) : (text.match(/[A-Za-z]+ ?|[^A-Za-z]{1,2}/g) ?? [text])
  const read = useWordsRead(box, words.length)
  return (
    <section className="wrap py-24">
      <p ref={box} className="heading-2 tagline max-w-[960px]">
        {words.map((word, i) => <span key={i} data-read={i < read}>{word}</span>)}
      </p>
    </section>
  )
}

function Schedule({ t, lang }: { t: Content['schedule']; lang: Lang }) {
  return (
    <section id="schedule" className="wrap scroll-mt-24 py-16 lg:py-24">
      <div className="reveal grid items-center gap-10 lg:grid-cols-[2fr_3fr] lg:gap-16">
        <div>
          <h2 className="heading-3">{t.title}</h2>
          <p className="body-3 mt-4 text-muted">{t.body}</p>
          <ul className="mt-6 flex flex-col gap-3">
            {t.points.map((p) => <li key={p} className="body-5 flex gap-3"><Check aria-hidden weight="bold" className="mt-1 shrink-0 text-accent" /> {p}</li>)}
          </ul>
        </div>
        <Screen name="scheduled" lang={lang} alt={t.alt} />
      </div>
    </section>
  )
}

function Screen({ name, lang, alt }: { name: string; lang: Lang; alt: string }) {
  return (
    <div className="rounded-3xl bg-tint p-2 lg:p-4">
      <img src={`/screens/${name}-${lang}.webp`} alt={alt} width={1600} height={1100} loading="lazy" decoding="async" className="h-auto w-full rounded-2xl lg:rounded-lg" />
    </div>
  )
}

function Places({ t }: { t: Content['places'] }) {
  const side = (item: Content['places']['computer'], Icon: typeof Desktop, look: string) => (
    <article className={`flex flex-col rounded-3xl p-6 lg:p-10 ${look}`}>
      <Icon aria-hidden size={32} />
      <h3 className="heading-4 mt-10 lg:mt-20">{item.title}</h3>
      <p className="body-3 mt-2 max-w-[400px]">{item.body}</p>
      <ul className="mt-6 flex flex-col gap-2">
        {item.points.map((p) => <li key={p} className="body-5 flex gap-2"><Check aria-hidden weight="bold" className="mt-1 shrink-0" /> {p}</li>)}
      </ul>
    </article>
  )
  return (
    <Section title={t.title}>
      <div className="grid gap-4 lg:grid-cols-2">
        {side(t.computer, Desktop, 'bg-blue text-white')}
        {side(t.cloud, Cloud, 'bg-tint')}
      </div>
    </Section>
  )
}

function Pricing({ t }: { t: Content['pricing'] }) {
  const prices = usePrices()
  return (
    <Section id="pricing" title={t.title} body={t.body}>
      <div className="grid gap-10 lg:grid-cols-[3fr_2fr] lg:gap-16">
        <div>
          <ul className="divide-y divide-line border-y border-line">
            {t.plans.map((plan) => {
              const now = prices.find((p) => p.id === plan.id)
              return (
                <li key={plan.id} className="flex flex-wrap items-baseline justify-between gap-x-6 gap-y-2 py-6">
                  <div>
                    <h3 className="heading-5">{plan.name}</h3>
                    <p className="body-3 mt-1 text-muted">{plan.detail}</p>
                  </div>
                  {now && <p className="heading-5 tabular-nums">{now.price} {now.currency} <span className="caption-2 text-muted">{t.period}</span></p>}
                </li>
              )
            })}
          </ul>
          {LINKS.pricing && (
            <a href={LINKS.pricing} className="link press button-md mt-6 inline-flex items-center gap-2 rounded-lg border border-line px-3 py-2 hover:border-ink">
              {t.link} <ArrowRight aria-hidden weight="bold" />
            </a>
          )}
        </div>
        <div className="flex flex-col justify-between rounded-3xl bg-blue p-6 text-white lg:p-10">
          <p aria-hidden className="heading-1 tabular-nums">0.00</p>
          <div className="mt-16">
            <h3 className="heading-5">{t.credit.title}</h3>
            <p className="body-3 mt-2">{t.credit.body}</p>
          </div>
        </div>
      </div>
    </Section>
  )
}

function Faq({ t }: { t: Content['faq'] }) {
  return (
    <section id="faq" className="wrap grid scroll-mt-24 gap-10 py-16 lg:grid-cols-[2fr_3fr] lg:gap-16 lg:py-24">
      <h2 className="reveal heading-3">{t.title}</h2>
      <div className="reveal divide-y divide-line border-y border-line">
        {t.items.map((item) => (
          <details key={item.q} className="faq">
            <summary className="link title-2 flex cursor-pointer items-center justify-between gap-4 rounded-md py-4 hover:text-accent">
              {item.q} <CaretDown aria-hidden weight="bold" className="caret shrink-0" />
            </summary>
            <p className="body-3 max-w-[560px] pb-6 text-muted">{item.a}</p>
          </details>
        ))}
      </div>
    </section>
  )
}

function Footer({ t, lang }: { t: Content; lang: Lang }) {
  const f = t.footer
  const list = (title: string, links: [string, string | undefined][]) => {
    const set = links.filter((l): l is [string, string] => Boolean(l[1]))
    return set.length > 0 && (
      <nav aria-label={title}>
        <p className="title-4">{title}</p>
        <ul className="mt-3 flex flex-col gap-2">
          {set.map(([name, href]) => <li key={name}><a href={href} className="link body-6 rounded-md text-muted hover:text-ink">{name}</a></li>)}
        </ul>
      </nav>
    )
  }
  return (
    <footer className="wrap pb-10">
      <div className="flex flex-wrap justify-between gap-10 py-16">
        <div className="max-w-[320px]"><Logo /><p className="body-6 mt-4 text-muted">{f.about}</p></div>
        <div className="flex flex-wrap gap-16">
          {list(f.product, [[f.download, LINKS.download], [f.signIn, LINKS.app], [f.plans, LINKS.pricing]])}
          {list(f.help, [[f.guide, LINKS.guide], [t.nav.faq, '#faq'], [f.privacy, LINKS.privacy], [f.terms, LINKS.terms]])}
        </div>
      </div>
      <div className="flex flex-wrap items-center justify-between gap-4 border-t border-line pt-6">
        <p className="caption-5 text-muted">{f.trademark}</p>
        <Languages lang={lang} label={t.nav.language} />
      </div>
    </footer>
  )
}

export function App({ lang }: { lang: Lang }) {
  const t = CONTENT[lang]
  useReveals()
  return (
    <>
      <a href="#main" className="skip button-sm rounded-lg bg-accent px-3 py-2 text-navy">{t.skip}</a>
      <Nav t={t} lang={lang} />
      <main id="main">
        <Hero t={t} />
        <Shift t={t.shift} />
        <Section id="rules" title={t.rules.title} body={t.rules.body}><Rules t={t.rules} /></Section>
        <Tagline text={t.tagline} lang={lang} />
        <Schedule t={t.schedule} lang={lang} />
        <Places t={t.places} />
        <Section title={t.tools.title}>
          <ul className="grid gap-x-16 gap-y-10 sm:grid-cols-2 lg:grid-cols-3">
            {t.tools.items.map((item, i) => {
              const Icon = TOOL_ICONS[i]
              return (
                <li key={item.title}>
                  <Icon aria-hidden size={24} className="text-accent" />
                  <h3 className="title-2 mt-3">{item.title}</h3>
                  <p className="body-3 mt-1 text-muted">{item.body}</p>
                </li>
              )
            })}
          </ul>
        </Section>
        <Section title={t.steps.title}>
          <ol className="grid gap-10 lg:grid-cols-3 lg:gap-16">
            {t.steps.items.map((item, i) => (
              <li key={item.title}>
                <p aria-hidden className="heading-1 text-accent">{i + 1}</p>
                <h3 className="heading-6 mt-4">{item.title}</h3>
                <p className="body-3 mt-2 text-muted">{item.body}</p>
              </li>
            ))}
          </ol>
        </Section>
        <section className="wrap py-16 lg:py-24">
          <div className="reveal grid items-center gap-10 lg:grid-cols-[3fr_2fr] lg:gap-16">
            <div className="order-last lg:order-first"><Screen name="usage" lang={lang} alt={t.team.alt} /></div>
            <div>
              <h2 className="heading-3">{t.team.title}</h2>
              <p className="body-3 mt-4 text-muted">{t.team.body}</p>
              <dl className="mt-6 flex flex-col gap-4">
                {t.team.items.map((item) => (
                  <div key={item.title}><dt className="title-3">{item.title}</dt><dd className="body-6 mt-1 text-muted">{item.body}</dd></div>
                ))}
              </dl>
            </div>
          </div>
        </section>
        <Pricing t={t.pricing} />
        <Faq t={t.faq} />
        <section className="px-2 pt-10 lg:px-6">
          <div className="relative mx-auto max-w-[1360px] overflow-hidden rounded-3xl bg-tint px-6 pt-16 pb-64 lg:px-24 lg:py-24">
            <Ribbon className="final-mark" />
            <div className="relative max-w-[680px]">
              <h2 className="heading-1">{t.final.title.map((line) => <span key={line} className="block">{line}</span>)}</h2>
              <p className="body-3 mt-6">{t.final.body}</p>
              <div className="mt-6"><DownloadButton t={t} /></div>
            </div>
          </div>
        </section>
      </main>
      <Footer t={t} lang={lang} />
    </>
  )
}

export function NotFound({ lang }: { lang: Lang }) {
  const t = CONTENT[lang].missing
  return (
    <main className="wrap flex min-h-dvh flex-col items-start justify-center">
      <Logo />
      <h1 className="heading-2 mt-10">{t.title}</h1>
      <p className="body-3 mt-4 text-muted">{t.body}</p>
      <a href={PATHS[lang]} className="press button-md mt-6 rounded-lg bg-accent px-3 py-2 text-navy hover:bg-accent-soft">{t.back}</a>
    </main>
  )
}
