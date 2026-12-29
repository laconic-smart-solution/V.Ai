import { type RefObject, useEffect, useRef, useState } from 'react'
import { LINKS } from './links'

/** Shows each `.reveal` element once, when it first enters the screen. */
export function useReveals() {
  useEffect(() => {
    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (!entry.isIntersecting) continue
          entry.target.classList.add('is-in')
          observer.unobserve(entry.target)
        }
      },
      { rootMargin: '0px 0px -12% 0px' },
    )
    document.querySelectorAll('.reveal').forEach((el) => observer.observe(el))
    return () => observer.disconnect()
  }, [])
}

/** The id of the section in the middle of the screen, to mark it in the menu. */
export function useCurrentSection(ids: string[]) {
  const [current, setCurrent] = useState('')
  const key = ids.join()
  useEffect(() => {
    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (entry.isIntersecting) setCurrent(entry.target.id)
          else setCurrent((now) => (now === entry.target.id ? '' : now))
        }
      },
      { rootMargin: '-45% 0px -50% 0px' },
    )
    for (const id of key.split(',')) {
      const section = document.getElementById(id)
      if (section) observer.observe(section)
    }
    return () => observer.disconnect()
  }, [key])
  return current
}

/** How many of `count` words have passed the trigger line while `ref` scrolls up the screen. */
export function useWordsRead(ref: RefObject<HTMLElement | null>, count: number) {
  const [read, setRead] = useState(0)
  const frame = useRef(0)
  useEffect(() => {
    const measure = () => {
      frame.current = 0
      const box = ref.current?.getBoundingClientRect()
      if (!box) return
      const start = window.innerHeight * 0.85
      const end = window.innerHeight * 0.4
      const progress = (start - box.top) / (start - end + box.height * 0.5)
      setRead(Math.round(Math.min(1, Math.max(0, progress)) * count))
    }
    const onScroll = () => {
      frame.current ||= requestAnimationFrame(measure)
    }
    measure()
    window.addEventListener('scroll', onScroll, { passive: true })
    window.addEventListener('resize', onScroll)
    return () => {
      cancelAnimationFrame(frame.current)
      window.removeEventListener('scroll', onScroll)
      window.removeEventListener('resize', onScroll)
    }
  }, [ref, count])
  return read
}

export type Price = { id: string; price: string; currency: string }

/** Current plan prices from the workspace API. Empty when it is not set or does not answer. */
export function usePrices(): Price[] {
  const [prices, setPrices] = useState<Price[]>([])
  useEffect(() => {
    if (!LINKS.api) return
    const stop = new AbortController()
    fetch(`${LINKS.api}/api/v1/pricing`, { signal: stop.signal })
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error(String(r.status)))))
      .then((data: { page: { currency: string }; plans: { plans: { id: string; price: string }[] } }) =>
        setPrices(data.plans.plans.map((p) => ({ id: p.id, price: p.price, currency: data.page.currency }))),
      )
      .catch(() => {}) // the pricing page is linked either way
    return () => stop.abort()
  }, [])
  return prices
}
