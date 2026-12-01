import { Pin as PinIcon } from 'lucide-react'
import { bandOf, useCountUp } from './ui'
import { Stamp } from './Verdict'

const LABEL = { message: 'Message', qr: 'QR code', url: 'URL', transaction: 'Transaction', behavioral: 'Behaviour' }
/** Card positions: four evidence cards, or five when a QR code was decoded from a screenshot. */
function layout(result) {
  const keys = result.present_modalities?.includes('qr') ? ['message', 'qr', 'url', 'transaction', 'behavioral'] : ['message', 'url', 'transaction', 'behavioral']
  const w = keys.length === 5 ? 18.4 : 22, gap = keys.length === 5 ? 1.5 : 3
  return { w, slots: keys.map((key, i) => ({ key, label: LABEL[key], x: 1.5 + i * (w + gap) - (keys.length === 5 ? 0.5 : 0) })) }
}
const PIN_Y = 40 // % of board height where card pins sit

function summarise(key, result) {
  const c = result.components || {}
  if (key === 'message' && c.message) {
    const cat = c.message.category
    if (cat) return `${cat.name}${cat.status === 'experimental' ? ' (experimental)' : ''}`
    return c.message.ask_check_capped ? 'asks nothing of you' : `${c.message.signals.length} language signals`
  }
  if (key === 'url' && c.url) return `${c.url.host || 'link'} · ${c.url.predicted_class.replace('_', ' ')}`
  if (key === 'qr' && c.qr) {
    const p = c.qr.payment
    return p ? `pays ${p.payee_name || p.payee_vpa || 'unnamed'}${p.amount_text ? ` · ${p.amount_text}` : ''}` : c.qr.headline
  }
  if (key === 'transaction' && c.transaction) {
    const n = c.transaction.factors.length
    return n ? `${n} of ${c.transaction.rules_total} rules fired` : 'no rule fired'
  }
  if (key === 'behavioral' && c.transaction) {
    return c.transaction.factors.filter((f) => f.group === 'behaviour').slice(0, 2).map((f) => f.label.split(' ').slice(0, 3).join(' ')).join(' · ') || 'nothing unusual'
  }
  return ''
}

function EvidenceCard({ slot, result, index }) {
  const row = (result.breakdown || []).find((b) => b.modality === slot.key)
  const n = useCountUp(row?.risk_score ?? 0, 1200)
  const b = bandOf(row?.band)
  if (!row) {
    return (
      <div className="h-full border-[1.5px] border-dashed border-muted/70 p-4 flex flex-col justify-between opacity-70">
        <div className="eyebrow">{slot.label}</div>
        <div className="font-hand text-2xl text-muted -rotate-2">not supplied</div>
        <div className="eyebrow">ghost card</div>
      </div>
    )
  }
  return (
    <div className="h-full border border-ink/40 bg-paper p-4 flex flex-col justify-between shadow-[var(--shadow-paper)] rise-in" style={{ transform: `rotate(${index % 2 ? 1.1 : -1.1}deg)`, '--d': `${index * 0.12}s` }}>
      <div className="flex justify-between items-start">
        <span className="eyebrow">{slot.label}</span>
        <span className={`eyebrow ${b.text}`}>{row.band}</span>
      </div>
      <div className={`font-display text-6xl leading-none tabular-nums ${b.text}`}>{Math.round(n)}</div>
      <div className="text-xs leading-snug text-ink2 line-clamp-2">{summarise(slot.key, result)}</div>
    </div>
  )
}

/** Cork-board style case file: each modality is an index card pinned with red string to the verdict. */
export default function Pinboard({ result }) {
  const present = new Set(result.present_modalities)
  const { w: CARD_W, slots: SLOTS } = layout(result)
  const vb = bandOf(result.band)
  const verdictPin = { x: 50, y: 62 }
  const strings = SLOTS.map((s, i) => {
    const px = s.x + CARD_W / 2
    const midY = (PIN_Y + verdictPin.y) / 2 + 9 + (i % 2) * 3
    const row = (result.breakdown || []).find((b) => b.modality === s.key)
    return { ...s, d: `M ${px} ${PIN_Y} Q ${(px + verdictPin.x) / 2} ${midY} ${verdictPin.x} ${verdictPin.y}`, on: present.has(s.key), w: 1 + ((row?.risk_score ?? 0) / 100) * 2.2 }
  })
  const score = useCountUp(result.risk_score, 1100, 600)
  return (
    <div>
      {/* desktop board */}
      <div className="hidden md:block relative h-[470px]">
        <svg className="absolute inset-0 w-full h-full" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden>
          {strings.map((s, i) => (
            <path key={s.key} d={s.d} fill="none" stroke={s.on ? 'rgb(var(--signal))' : 'rgb(var(--muted))'} strokeWidth={s.on ? s.w : 0.9}
              strokeDasharray={s.on ? undefined : '6 6'} vectorEffect="non-scaling-stroke" strokeLinecap="round"
              className={s.on ? 'string-in' : ''} style={{ '--d': `${0.3 + i * 0.18}s`, opacity: s.on ? 0.95 : 0.5 }} />
          ))}
        </svg>
        {SLOTS.map((s, i) => (
          <div key={s.key} className="absolute" style={{ left: `${s.x}%`, top: '2%', width: `${CARD_W}%`, height: '36%' }}>
            <EvidenceCard slot={s} result={result} index={i} />
            <PinIcon className={`absolute left-1/2 -bottom-[18px] -translate-x-1/2 rotate-[20deg] ${present.has(s.key) ? 'text-signal fill-signal' : 'text-muted'}`} size={22} />
          </div>
        ))}
        <div className="absolute border border-ink/40 bg-paper2 shadow-[var(--shadow-lift)] flex flex-col items-center justify-center gap-3 px-6"
          style={{ left: '27%', width: '46%', top: '62%', height: '36%' }}>
          <PinIcon className="absolute left-1/2 -top-[18px] -translate-x-1/2 text-signal fill-signal rotate-[-12deg]" size={26} />
          <div className="flex items-center gap-7">
            <div className="text-center">
              <div className="eyebrow">fused score</div>
              <div className={`display text-7xl leading-none tabular-nums ${vb.text}`}>{Math.round(score)}</div>
            </div>
            <div className="thud" style={{ '--d': '1.2s' }}><Stamp band={result.band} size="md" delay={1200} /></div>
          </div>
          <div className="eyebrow text-center">weighted {Math.round(result.fusion.weighted_score)} · strongest {Math.round(result.fusion.strongest_score)} · completeness {Math.round(result.completeness_score * 100)}%</div>
        </div>
      </div>
      {/* mobile stack */}
      <div className="md:hidden grid grid-cols-2 gap-3">
        {SLOTS.map((s, i) => <div key={s.key} className="h-36"><EvidenceCard slot={s} result={result} index={i} /></div>)}
        <div className="col-span-2 border-[1.5px] border-ink bg-paper2 p-5 flex items-center justify-between">
          <div><div className="eyebrow">fused score</div><div className={`font-display text-6xl ${vb.text}`}>{Math.round(score)}</div></div>
          <Stamp band={result.band} size="sm" />
        </div>
      </div>
    </div>
  )
}
