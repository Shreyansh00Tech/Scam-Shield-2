import { useEffect, useState } from 'react'
import { ArrowDown, ScanText } from 'lucide-react'
import { api } from '../services/api'
import { Exhibit } from './Exhibit'
import { Stamp } from './Verdict'
import { bandOf } from './ui'

const SPECIMEN = 'Dear customer, your SBI account will be blocked today. Update KYC immediately at secure-sbi.top/verify or share the OTP with our officer.'

/** Live specimen: the hero's example SMS is scored by the real model on load (not saved to the ledger). */
function LiveSpecimen() {
  const [r, setR] = useState(null)
  const [failed, setFailed] = useState(false)
  useEffect(() => { api.analyzeMessage(SPECIMEN, { save: false }).then(setR).catch(() => setFailed(true)) }, [])
  const b = r && bandOf(r.band)
  return (
    <div className="relative max-w-[540px] mx-auto md:mx-0 md:ml-auto">
      <div className="absolute inset-0 translate-x-3 translate-y-4 rotate-[3deg] bg-paper3 border border-ink/15 shadow-[var(--shadow-paper)]" aria-hidden />
      <div className="relative rotate-[-1.2deg]">
        {r ? (
          <Exhibit text={SPECIMEN} result={r} label="Exhibit A · SMS, 02:14" meta={`scored live · ${r.model.replace(/_/g, ' ')}`} startAt={500} stagger={0.2} />
        ) : (
          <figure className="relative bg-paper2 border border-ink/25 px-6 md:px-8 pt-10 pb-7 shadow-[var(--shadow-paper)] overflow-hidden">
            <figcaption className="absolute top-3 left-6 right-5 flex justify-between label"><span>Exhibit A · SMS, 02:14</span><span>{failed ? 'model offline' : 'scoring…'}</span></figcaption>
            {!failed && <div className="absolute left-0 right-0 h-[2px] bg-signal scanline shadow-[0_0_16px_3px_rgb(var(--signal)/.35)]" aria-hidden />}
            <p className="typed text-[15px] md:text-[16px] leading-[2.15]">{SPECIMEN}</p>
          </figure>
        )}
        {r && (
          <div className="absolute -bottom-9 right-2 md:-right-6 pointer-events-none">
            <Stamp band={r.band} label={`${b.word} · ${Math.round(r.risk_score)}`} size="md" delay={500 + 6 * 200 + 350} />
          </div>
        )}
      </div>
    </div>
  )
}

function Evidence() {
  const [m, setM] = useState(null)
  useEffect(() => { api.models().then((d) => setM(d.metrics)).catch(() => {}) }, [])
  if (!m) return <p className="mt-10 h-12" aria-hidden />
  const ext = m.messages.external_test
  return (
    <p className="mt-10 pt-5 border-t border-ink/20 max-w-[58ch] text-[15px] leading-relaxed text-ink2 fade-in">
      Trained on <b className="text-ink tabular-nums">{m.messages.data.rows.toLocaleString('en-IN')}</b> messages and{' '}
      <b className="text-ink tabular-nums">{m.urls.data.rows.toLocaleString('en-IN')}</b> URLs, all from real public research datasets.
      {ext && <> On <b className="text-ink tabular-nums">{ext.n.toLocaleString('en-IN')}</b> scam texts from a dataset it never saw, it flagged <b className="text-signal tabular-nums">{((ext.recall_with_rules ?? ext.recall) * 100).toFixed(1)}%</b>.</>}
    </p>
  )
}

export default function Hero({ onStart, onScreenshot }) {
  return (
    <section className="relative pt-12 pb-24 md:pt-20 md:pb-32">
      <div className="grid md:grid-cols-[1.1fr_1fr] gap-16 md:gap-10 items-center">
        <div>
          <h1 className="display text-[clamp(3.5rem,8.4vw,6rem)] tracking-[-0.03em] rise-in">
            Every scam<br />leaves a <em className="text-signal pr-2">tell.</em>
          </h1>
          <p className="mt-8 max-w-[46ch] text-lg md:text-xl text-ink2 leading-relaxed rise-in" style={{ '--d': '.12s' }}>
            Paste a suspicious SMS, link or payment — or drop a screenshot. ScamShield marks the exact words and parts that gave it away, decodes any UPI QR code, and shows the evidence behind every score.
          </p>
          <div className="mt-10 flex flex-wrap items-center gap-x-6 gap-y-4 rise-in" style={{ '--d': '.22s' }}>
            <button className="btn" onClick={onStart}><span>Check a message</span><ArrowDown size={16} /></button>
            {onScreenshot && <button className="btn btn-ghost" onClick={onScreenshot}><ScanText size={16} /><span>Read a screenshot</span></button>}
            <span className="font-hand text-2xl text-muted -rotate-2 basis-full">advisory only — never an auto-blocker</span>
          </div>
          <Evidence />
        </div>
        <LiveSpecimen />
      </div>
    </section>
  )
}
