import { ArrowRight, Check, Info } from 'lucide-react'
import { Stamp } from './Verdict'
import { bandOf, useAfter } from './ui'

const PAYMENT = new Set(['upi_pay', 'upi_mandate', 'bharat_qr'])

function Row({ name, children, sub }) {
  return (
    <div className="grid grid-cols-[6.5rem_1fr] gap-3 py-2 border-b border-dashed border-ink/20 items-baseline">
      <dt className="text-muted text-[11px] uppercase tracking-[0.14em]">{name}</dt>
      <dd className="min-w-0 break-words">{children}{sub && <span className="block text-[11px] text-muted mt-0.5">{sub}</span>}</dd>
    </div>
  )
}

/** A decoded payment QR re-set as a payment slip: who is paid, how much, and the one fact that matters. */
export default function QrSlip({ r }) {
  const on = useAfter(250, r.payment?.payee_vpa || r.headline)
  const b = bandOf(r.band)
  if (!PAYMENT.has(r.qr_type)) {
    return (
      <div className="max-w-3xl">
        <p className="display text-[1.9rem] leading-tight">{r.headline}</p>
        {r.url_analysis && (
          <p className="mt-3 text-sm text-ink2">The link was checked offline like any other: <span className={`font-semibold ${bandOf(r.url_analysis.band).text}`}>{r.url_analysis.band} · {Math.round(r.url_analysis.risk_score)}</span> for {r.url_analysis.registered_domain || r.url_analysis.host}. Details are in the URL evidence below.</p>
        )}
        {r.value && <p className="mt-3 typed text-[13px] text-ink2 break-all">{r.value}</p>}
      </div>
    )
  }
  const p = r.payment
  const mandate = r.qr_type === 'upi_mandate'
  return (
    <div className="grid lg:grid-cols-[minmax(0,1fr)_minmax(0,1.05fr)] gap-10 lg:gap-14 items-start">
      <figure className="relative">
        <div className="relative bg-paper2 border border-ink/25 px-6 md:px-8 pt-10 pb-8 shadow-[var(--shadow-paper)] overflow-hidden">
          <figcaption className="absolute top-3 left-6 right-6 flex justify-between gap-3 label"><span className="truncate">Exhibit · decoded QR</span><span className="whitespace-nowrap">{r.qr_type === 'bharat_qr' ? 'Bharat QR' : mandate ? 'UPI AutoPay' : 'UPI pay'}{p.app ? ` · ${p.app}` : ''}</span></figcaption>
          <dl className="typed text-[14px]">
            <Row name="Pays to">{p.payee_name || <span className="text-signal">no name given</span>}</Row>
            <Row name="UPI ID" sub={p.merchant ? `merchant code ${p.merchant_code}` : 'no merchant code - a personal account'}>{p.payee_vpa || '—'}</Row>
            <Row name="Amount">{p.amount_text || <span className="text-muted">left for you to type</span>}</Row>
            {p.note && <Row name="Note">“{p.note}”</Row>}
          </dl>
          <div className="mt-6 flex items-center gap-3 typed text-[11px] uppercase tracking-[0.14em]">
            <span className="border border-ink/50 px-2.5 py-1.5 bg-paper">your account</span>
            <span className="flex-1 relative h-px bg-signal/70"><ArrowRight size={14} className="absolute -right-1 -top-[7px] text-signal" /></span>
            <span className="border border-ink/50 px-2.5 py-1.5 bg-paper truncate max-w-[45%]">{p.payee_name || p.payee_vpa || 'payee'}</span>
          </div>
          <div className="mt-5 flex justify-center pointer-events-none -rotate-2"><Stamp band={r.band} label={mandate ? 'Debits again and again' : 'Pays out · never in'} size="sm" delay={700} go={on} /></div>
        </div>
      </figure>

      <div>
        <p className="display text-[1.85rem] md:text-[2.1rem] leading-[1.05]">{r.headline}</p>
        <p className="mt-3 font-hand text-[1.7rem] leading-tight text-signal">QR scan karne se paise sirf jaate hain, aate kabhi nahi.</p>
        <div className="mt-7">
          {r.factors.length ? (
            <ol className="typed text-[13px]">
              {r.factors.map((f, i) => (
                <li key={f.id} className="grid grid-cols-[3rem_1fr] gap-3 py-2 border-b border-dashed border-ink/20 rise-in" style={{ '--d': `${0.2 + i * 0.07}s` }}>
                  <span className="text-signal tabular-nums text-right">+{f.points}</span>
                  <span><span className="text-ink">{f.label}</span><span className="block text-[11px] text-muted mt-0.5">{f.detail}</span></span>
                </li>
              ))}
              <li className="grid grid-cols-[3rem_1fr] gap-3 pt-3 font-semibold"><span className={`tabular-nums text-right ${b.text}`}>{Math.round(r.risk_score)}</span><span>QR risk / 100</span></li>
            </ol>
          ) : <p className="text-sm text-ink2 leading-relaxed">No warning sign: a named payee{p.merchant ? ' with a merchant code' : ''} and nothing in the message promising money back. It is still a payment — scan it only if you mean to pay {p.payee_name || 'them'}.</p>}
          {r.passed_checks?.length > 0 && (
            <ul className="mt-5 flex flex-wrap gap-1.5">{r.passed_checks.map((c) => <li key={c.id} className="chip chip-static text-muted"><Check size={11} className="text-teal" />{c.label}</li>)}</ul>
          )}
          <p className="text-xs text-muted mt-5 flex gap-2"><Info size={14} className="shrink-0 mt-0.5" />Checked against a public rule book of {r.rules_total} rules — every point above comes from one of them.</p>
        </div>
      </div>
    </div>
  )
}
