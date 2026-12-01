import { useEffect, useRef, useState } from 'react'

export const BAND = {
  LOW: { text: 'text-teal', bg: 'bg-teal', var: 'var(--teal)', word: 'Low risk', verdict: 'Looks routine' },
  MEDIUM: { text: 'text-ochre', bg: 'bg-ochre', var: 'var(--ochre)', word: 'Medium risk', verdict: 'Verify before acting' },
  HIGH: { text: 'text-signal', bg: 'bg-signal', var: 'var(--signal)', word: 'High risk', verdict: 'Likely a scam' },
}
export const bandOf = (b) => BAND[b] || BAND.LOW
export const rgb = (v, a = 1) => `rgb(${v} / ${a})`

export const prefersReducedMotion = () => typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches

/** Layout wrapper kept for API compatibility. Content is always visible: no scroll-gated hiding. */
export function Reveal({ children, className = '', as: Tag = 'div' }) {
  return <Tag className={className}>{children}</Tag>
}

/** Animated number that eases up to `value` after `delay` ms (instant with reduced motion). */
export function useCountUp(value, duration = 1200, delay = 0, enabled = true) {
  const to = Number(value) || 0
  const [n, setN] = useState(prefersReducedMotion() ? to : 0)
  useEffect(() => {
    if (prefersReducedMotion()) { setN(to); return undefined }
    if (!enabled) { setN(0); return undefined }
    let raf, start
    const tick = (t) => {
      start ??= t + delay
      const p = Math.max(0, Math.min((t - start) / duration, 1))
      setN(to * (1 - Math.pow(1 - p, 4)))
      if (p < 1) raf = requestAnimationFrame(tick)
    }
    setN(0)
    raf = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(raf)
  }, [to, duration, delay, enabled])
  return n
}

/** Flips to true after `ms` (immediately with reduced motion) - used to sequence authored moments. */
export function useAfter(ms, key, enabled = true) {
  const [on, setOn] = useState(() => prefersReducedMotion())
  useEffect(() => {
    if (prefersReducedMotion()) { setOn(true); return undefined }
    setOn(false)
    if (!enabled) return undefined
    const t = setTimeout(() => setOn(true), ms)
    return () => clearTimeout(t)
  }, [ms, key, enabled])
  return on
}

/** True once the element is on screen AND has stopped moving (smooth scroll settled). Starts sequences only when they can be seen. */
export function useInView(threshold = 0.3) {
  const ref = useRef(null)
  const [seen, setSeen] = useState(false)
  useEffect(() => {
    const el = ref.current
    if (!el || seen) return undefined
    if (typeof IntersectionObserver === 'undefined') { setSeen(true); return undefined }
    let raf = 0, last = null, still = 0
    const settle = () => {
      const top = el.getBoundingClientRect().top
      still = last !== null && Math.abs(top - last) < 0.5 ? still + 1 : 0
      last = top
      if (still >= 3) { document.documentElement.dataset.seqStart = String(performance.now()); setSeen(true); return }
      raf = requestAnimationFrame(settle)
    }
    const io = new IntersectionObserver(([e]) => {
      cancelAnimationFrame(raf)
      if (e.isIntersecting) { last = null; still = 0; raf = requestAnimationFrame(settle) }
    }, { threshold })
    io.observe(el)
    return () => { io.disconnect(); cancelAnimationFrame(raf) }
  }, [seen, threshold])
  return [ref, seen]
}

export function Eyebrow({ children, className = '' }) {
  return <div className={`label ${className}`}>{children}</div>
}

/** Section heading: the heading carries its own weight - no kicker above it. */
export function SectionTitle({ children, sub, aside }) {
  return (
    <header className="mb-10 md:mb-14 grid md:grid-cols-[1fr_auto] gap-6 items-end">
      <div>
        <h2 className="display text-[clamp(2.6rem,6vw,5.25rem)] max-w-4xl">{children}</h2>
        {sub && <p className="mt-5 max-w-[62ch] text-ink2 text-lg leading-relaxed">{sub}</p>}
      </div>
      {aside}
    </header>
  )
}

export function Pin({ status }) {
  const base = 'inline-block w-3 h-3 rounded-full border-2'
  if (status === 'supported') return <span className={`${base} border-ink bg-ink`} aria-hidden />
  if (status === 'experimental') return <span className={`${base} border-ochre bg-ochre`} aria-hidden />
  return <span className={`${base} border-dashed border-muted`} aria-hidden />
}

/** Small authored mark used as a separator (replaces glyph ornaments). */
export function Seal({ className = '', size = 14 }) {
  return (
    <svg width={size} height={size} viewBox="0 0 20 20" className={className} aria-hidden>
      <circle cx="10" cy="10" r="8" fill="none" stroke="currentColor" strokeWidth="1.6" />
      <circle cx="10" cy="10" r="3.2" fill="currentColor" />
    </svg>
  )
}

export const fmt = (n, d = 1) => (typeof n === 'number' ? n.toFixed(d) : n)
export const pct = (n, d = 1) => (typeof n === 'number' ? `${(n * 100).toFixed(d)}%` : n)
