import { useEffect, useRef } from 'react'
import { Seal, prefersReducedMotion } from './ui'

const TELLS = ['urgency pressure', 'OTP request', 'look-alike domain', 'new device at 2 a.m.', 'first-time payee', 'authority impersonation', 'shortened link', 'amount 12× baseline', 'reward lure', 'KYC deadline', 'raw-IP host', 'scan-to-receive QR', 'velocity spike']

/** Ticker of common tells that slides only while the page scrolls past it - no idle loop. */
export default function Marquee() {
  const wrap = useRef(null)
  const track = useRef(null)
  useEffect(() => {
    if (prefersReducedMotion()) return undefined
    let raf = 0
    const update = () => {
      raf = 0
      const el = wrap.current, t = track.current
      if (!el || !t) return
      const r = el.getBoundingClientRect()
      const vh = window.innerHeight
      if (r.bottom < 0 || r.top > vh) return
      const p = Math.min(1, Math.max(0, (vh - r.top) / (vh + r.height)))
      t.style.transform = `translate3d(${-p * 32}%,0,0)`
    }
    const onScroll = () => { if (!raf) raf = requestAnimationFrame(update) }
    update()
    window.addEventListener('scroll', onScroll, { passive: true })
    window.addEventListener('resize', onScroll)
    return () => { window.removeEventListener('scroll', onScroll); window.removeEventListener('resize', onScroll); cancelAnimationFrame(raf) }
  }, [])
  const row = [...TELLS, ...TELLS]
  return (
    <div ref={wrap} className="border-y border-ink bg-ink text-paper overflow-hidden py-3.5 -mx-5 md:-mx-10" aria-hidden>
      <div ref={track} className="flex w-max gap-10 display text-3xl md:text-[2.4rem] italic whitespace-nowrap will-change-transform">
        {row.map((t, i) => <span key={i} className="flex items-center gap-10">{t}<Seal className="text-signal not-italic" size={16} /></span>)}
      </div>
    </div>
  )
}
