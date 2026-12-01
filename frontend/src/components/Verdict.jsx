import { bandOf, useAfter, useCountUp } from './ui'

/** Rubber-stamp verdict with rough inky edges (SVG displacement filter). Lands after `delay` ms. */
export function Stamp({ band, label, size = 'lg', delay = 0, go = true }) {
  const b = bandOf(band)
  const show = useAfter(delay, `${band}${label}`, go)
  const sizes = { lg: 'text-[2.6rem] md:text-[3.4rem] px-6 py-2.5', md: 'text-3xl px-5 py-2', sm: 'text-xl px-3 py-1' }
  return (
    <div className={`inline-block ${show ? 'stamp-in' : 'opacity-0'}`} style={{ color: `rgb(${b.var})`, '--d': '0s' }}>
      <svg width="0" height="0" className="absolute" aria-hidden><filter id="rough"><feTurbulence type="fractalNoise" baseFrequency="0.045" numOctaves="3" seed="4" result="n" /><feDisplacementMap in="SourceGraphic" in2="n" scale="3" /></filter></svg>
      <div className={`display uppercase tracking-[0.06em] leading-none border-[5px] border-double ${sizes[size]} select-none whitespace-nowrap`}
        style={{ filter: 'url(#rough)', borderColor: 'currentColor', mixBlendMode: 'multiply', opacity: 0.94 }}>
        {label || b.word}
      </div>
    </div>
  )
}

/** Circular score dial: hairline ticks, inked arc that sweeps to the score. */
export function Dial({ score, band, size = 208, delay = 0, go = true }) {
  const n = useCountUp(score, 1100, delay, go)
  const started = useAfter(delay, `${score}`, go)
  const b = bandOf(band)
  const r = 86, c = 2 * Math.PI * r
  return (
    <div className="relative shrink-0" style={{ width: size, height: size }} role="img" aria-label={`Risk score ${Math.round(score)} out of 100, ${b.word}`}>
      <svg viewBox="0 0 220 220" className="w-full h-full -rotate-90" aria-hidden>
        {Array.from({ length: 60 }, (_, i) => {
          const a = (i / 60) * 2 * Math.PI, long = i % 5 === 0
          const r1 = 104, r2 = long ? 96 : 100
          return <line key={i} x1={110 + r1 * Math.cos(a)} y1={110 + r1 * Math.sin(a)} x2={110 + r2 * Math.cos(a)} y2={110 + r2 * Math.sin(a)} stroke="rgb(var(--ink))" strokeOpacity={long ? 0.7 : 0.25} strokeWidth={long ? 1.4 : 1} />
        })}
        <circle cx="110" cy="110" r={r} fill="none" stroke="rgb(var(--ink))" strokeOpacity=".09" strokeWidth="12" />
        {started && <circle cx="110" cy="110" r={r} fill="none" stroke={`rgb(${b.var})`} strokeWidth="12" strokeDasharray={c} strokeDashoffset={c * (1 - n / 100)} />}
      </svg>
      <div className="absolute inset-0 grid place-items-center text-center">
        <div>
          <div className="display text-[4.4rem] leading-none tabular-nums">{started ? Math.round(n) : <span className="text-muted">—</span>}</div>
          <div className="label mt-1.5">risk / 100</div>
        </div>
      </div>
    </div>
  )
}

/** LOW | MEDIUM | HIGH ruler with a travelling pointer. */
export function BandRuler({ score, delay = 0, go = true }) {
  const n = useCountUp(score, 1300, delay, go)
  const started = useAfter(delay, `${score}`, go)
  return (
    <div className="w-full">
      <div className="relative h-2.5 flex rounded-[1px] overflow-visible">
        <div className="bg-teal/75" style={{ width: '30.5%' }} />
        <div className="bg-ochre/75" style={{ width: '40%' }} />
        <div className="bg-signal/80 flex-1" />
        <div className={`absolute -top-2.5 w-0 h-0 border-x-[6px] border-x-transparent border-t-[9px] border-t-ink transition-opacity duration-200 ${started ? 'opacity-100' : 'opacity-0'}`} style={{ left: `calc(${n}% - 6px)` }} />
      </div>
      <div className="flex justify-between label mt-2 tabular-nums"><span>0</span><span>30</span><span>70</span><span>100</span></div>
    </div>
  )
}

/** Verdict column: dial, stamp, plain-language verdict, ruler. Sequenced to land after the exhibit's marks. */
export function VerdictPanel({ result, delay = 1100, go = true, dialAt = 250 }) {
  const b = bandOf(result.band)
  const said = useAfter(delay + 150, result.history_id ?? result.risk_score, go)
  return (
    <div className="flex flex-col items-start gap-6">
      <div className="flex items-center gap-x-6 gap-y-4 flex-wrap">
        <Dial score={result.risk_score} band={result.band} delay={dialAt} go={go} />
        <div className={go ? 'thud' : ''} style={{ '--d': `${delay / 1000}s` }} aria-hidden><Stamp band={result.band} size="md" delay={delay} go={go} /></div>
      </div>
      <div className="w-full">
        <p className={`display text-[2rem] leading-tight ${b.text} ${said ? 'ink-in' : 'opacity-0'}`} style={{ '--d': '0s', animationDuration: '.4s' }}>{b.verdict}.</p>
        <div className="mt-5"><BandRuler score={result.risk_score} delay={dialAt} go={go} /></div>
        <p className="mt-4 text-sm text-ink2 max-w-[42ch] leading-relaxed">Bands are operational thresholds — 0–30 low, 31–70 medium, 71–100 high — not calibrated probabilities.</p>
      </div>
    </div>
  )
}
