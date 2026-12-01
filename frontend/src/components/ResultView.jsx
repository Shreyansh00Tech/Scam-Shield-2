import { useState } from 'react'
import { ShieldCheck, Lock, TriangleAlert, ChevronDown, Info, CornerDownRight, Copy, Check } from 'lucide-react'
import QrSlip from './QrSlip'
import WhereItLands from '../atlas/WhereItLands'
import { VerdictPanel } from './Verdict'
import ShapBars from './ShapBars'
import Pinboard from './Pinboard'
import { Exhibit, TxnSlip, UrlAnatomy, buildTells } from './Exhibit'
import { Eyebrow, bandOf, useInView } from './ui'

function Signals({ signals }) {
  if (!signals?.length) return <p className="text-sm text-muted">No lexicon-based pressure tactics detected.</p>
  return (
    <ul className="grid sm:grid-cols-2 gap-x-8 gap-y-3">
      {signals.map((s, i) => (
        <li key={s.id} className="flex gap-3 items-start rise-in" style={{ '--d': `${i * 60}ms` }}>
          <span className="flex gap-0.5 mt-1.5">{[0, 1, 2].map((d) => <i key={d} className={`w-1.5 h-4 ${d < Math.ceil(s.strength * 3) ? 'bg-signal' : 'bg-ink/15'}`} />)}</span>
          <div>
            <div className="font-medium leading-tight">{s.label}</div>
            <div className="typed text-[11px] text-muted mt-0.5">{s.matches.map((m) => `“${m}”`).join('  ')}</div>
          </div>
        </li>
      ))}
    </ul>
  )
}

function Advisory({ items, disclaimer }) {
  return (
    <div className="bg-paper2 border border-ink/25 p-6 md:p-8">
      <h3 className="display text-3xl flex items-center gap-3"><ShieldCheck size={22} strokeWidth={1.6} className="text-teal" />What you can do now</h3>
      <ol className="mt-5 grid md:grid-cols-2 gap-x-10 gap-y-4">
        {items.map((a, i) => (
          <li key={i} className="flex gap-4 text-[15px] leading-relaxed"><span className="display italic text-signal text-2xl leading-none mt-0.5 tabular-nums">{i + 1}</span><span>{a}</span></li>
        ))}
      </ol>
      <p className="mt-6 pt-4 rule-thin text-xs text-muted flex gap-2"><Info size={14} className="shrink-0 mt-0.5" />{disclaimer}</p>
    </div>
  )
}

const SOURCE_WORD = { real_dataset: 'Trained on real public data', rules: 'Public rule book', formula: 'Fixed formula' }

function Provenance({ p }) {
  if (!p) return null
  const tag = SOURCE_WORD[p.source || p.method]
  return (
    <div className="mt-6 note px-4 py-3 text-[13px] text-ink2 leading-relaxed flex gap-3">
      <Info size={15} className="text-ochre shrink-0 mt-0.5" />
      <p>{tag && <span className="label text-ochre mr-2">{tag}</span>}{p.caveat || p.note}</p>
    </div>
  )
}

function Asks({ r }) {
  if (r.asks?.length) {
    return (
      <ul className="space-y-2.5">
        {r.asks.map((a, i) => (
          <li key={a.id} className="flex flex-wrap items-baseline gap-x-3 rise-in" style={{ '--d': `${i * 60}ms` }}>
            <TriangleAlert size={14} className="text-signal shrink-0 translate-y-[2px]" />
            <span className="font-medium">It wants you to {a.label}</span>
            <span className="typed text-[11px] text-muted break-all">“{a.evidence}”</span>
          </li>
        ))}
      </ul>
    )
  }
  return (
    <div className="text-sm text-ink2 leading-relaxed max-w-prose">
      <p className="flex gap-2"><ShieldCheck size={16} className="text-teal shrink-0 mt-0.5" />Nothing on the sender's side: no link, phone number, reply, code or payment request.</p>
      {r.ask_check_capped && <p className="mt-2 text-muted">The text model alone scored it <span className="tabular-nums text-ink">{Math.round(r.model_score)}</span> — public training data has almost no genuine bank or delivery alerts, so formal wording looks suspicious to it. Because the message asks nothing of you, the score was capped at <span className="tabular-nums text-ink">{Math.round(r.risk_score)}</span>.</p>}
    </div>
  )
}

function Section({ title, children, defaultOpen = true }) {
  const [open, setOpen] = useState(defaultOpen)
  return (
    <div className="rule-thin pt-5">
      <button onClick={() => setOpen(!open)} aria-expanded={open} className="w-full flex items-center justify-between text-left group py-1">
        <span className="text-[15px] font-semibold tracking-[-0.005em] group-hover:text-signal transition-colors">{title}</span>
        <ChevronDown size={16} className={`transition-transform duration-300 ${open ? 'rotate-180' : ''}`} />
      </button>
      {open && <div className="mt-5 pb-4 tab-panel">{children}</div>}
    </div>
  )
}

function MessageDetail({ r, text }) {
  return (
    <>
      <Section title="Category">
        {r.category ? (
          <div className="flex flex-wrap items-baseline gap-4">
            <span className="font-display text-4xl">{r.category.name}</span>
            <span className="font-mono text-xs text-muted">confidence {(r.category.confidence * 100).toFixed(0)}% · status {r.category.status}</span>
            {r.category.caveat && <span className="text-xs text-ochre flex items-center gap-1.5 basis-full"><TriangleAlert size={13} />{r.category.caveat}</span>}
          </div>
        ) : <p className="text-sm text-muted">No category reported: either the score is low, or the best-matching category has no trained labels.</p>}
      </Section>
      <Section title="What it asks you to do"><Asks r={r} /></Section>
      {r.context_notes?.length > 0 && <div className="mb-2 space-y-1">{r.context_notes.filter((n) => !n.startsWith('The message asks you to do nothing')).map((n, i) => <p key={i} className="text-sm text-ink2 flex gap-2"><Info size={15} className="shrink-0 mt-0.5 text-teal" />{n}</p>)}</div>}
      <Section title="Pressure tactics found (rule-based lexicon, shown beside the ML score)"><Signals signals={r.signals} /></Section>
      {r.embedded_urls?.length > 0 && (
        <Section title="Links inside the message — analysed offline, never opened">
          <ul className="space-y-2">{r.embedded_urls.map((u, i) => (
            <li key={i} className="flex flex-wrap gap-x-4 items-baseline font-mono text-sm"><span className={bandOf(u.band).text}>{u.risk_score}</span><span>{u.host}</span><span className="text-muted text-xs">{(CLASS_WORD[u.predicted_class] || u.predicted_class).toLowerCase()}</span></li>
          ))}</ul>
        </Section>
      )}
      <Section title="Explanation"><ShapBars explanation={r.explanation} title="Terms driving the score" /></Section>
      {r.atlas && <Section title="Where it lands on the Scam Atlas"><WhereItLands loc={r.atlas} text={text} /></Section>}
    </>
  )
}

const CLASS_WORD = { legitimate: 'Legitimate', phishing: 'Phishing', malicious: 'Malicious payload', suspicious_unknown: 'Unknown destination' }

function UrlDetail({ r }) {
  const p = r.class_probabilities.phishing
  return (
    <>
      <div className="flex items-center gap-2 text-sm text-teal -mt-2 mb-2"><Lock size={14} />{r.safety_note}</div>
      <Section title={`Decision — ${CLASS_WORD[r.predicted_class] || r.predicted_class} · ${r.registered_domain || r.host}`}>
        <div className="grid md:grid-cols-[1fr_1fr] gap-8">
          <div>
            <Eyebrow>URL model ({r.model.replace(/_/g, ' ')})</Eyebrow>
            <div className="mt-3 grid grid-cols-[96px_1fr_52px] items-center gap-3 text-sm">
              <span className="font-mono text-xs">phishing</span>
              <div className="h-2.5 bg-ink/10"><div className="h-full bar-grow bg-signal" style={{ width: `${p * 100}%` }} /></div>
              <span className="font-mono text-xs text-right">{(p * 100).toFixed(1)}%</span>
              <span className="font-mono text-xs">legitimate</span>
              <div className="h-2.5 bg-ink/10"><div className="h-full bar-grow bg-teal" style={{ width: `${(1 - p) * 100}%`, '--d': '80ms' }} /></div>
              <span className="font-mono text-xs text-right">{((1 - p) * 100).toFixed(1)}%</span>
            </div>
            <p className="text-xs text-muted mt-3">{r.uses_https ? 'Uses HTTPS — note that most phishing sites do too, so it is not counted as a safety signal.' : 'No HTTPS.'}</p>
          </div>
          <div>
            <Eyebrow>Rules applied after the model</Eyebrow>
            {r.rule_adjustments.length ? (
              <ul className="mt-3 space-y-2">{r.rule_adjustments.map((a, i) => <li key={i} className="text-sm flex gap-2 fade-in"><CornerDownRight size={15} className="text-signal shrink-0 mt-0.5" />{a}</li>)}</ul>
            ) : <p className="mt-3 text-sm text-muted">None — the score is the model's score.</p>}
          </div>
        </div>
      </Section>
      <Section title="Explanation"><ShapBars explanation={r.explanation} title="URL traits driving the model score" /></Section>
      <Section title="All extracted lexical features" defaultOpen={false}>
        <div className="grid sm:grid-cols-2 md:grid-cols-3 gap-x-8 gap-y-1 font-mono text-xs">{Object.entries(r.features).map(([k, v]) => <div key={k} className="flex justify-between border-b border-ink/10 py-1"><span className="text-muted">{k}</span><span>{String(v)}</span></div>)}</div>
      </Section>
    </>
  )
}

function TxnDetail({ r }) {
  const total = r.factors.reduce((t, f) => t + f.points, 0)
  return (
    <>
      <div className="grid md:grid-cols-[minmax(0,1.3fr)_minmax(0,1fr)] gap-10">
        <div>
          <Eyebrow>How the score adds up</Eyebrow>
          {r.factors.length ? (
            <ol className="mt-3 typed text-[13px]">
              {r.factors.map((f, i) => (
                <li key={f.id} className="grid grid-cols-[3rem_1fr] gap-3 py-2 border-b border-dashed border-ink/20 rise-in" style={{ '--d': `${i * 60}ms` }}>
                  <span className="text-signal tabular-nums text-right">+{f.points}</span>
                  <span><span className="text-ink">{f.label}</span><span className="block text-[11px] text-muted mt-0.5">{f.detail}</span></span>
                </li>
              ))}
              <li className="grid grid-cols-[3rem_1fr] gap-3 pt-3 font-semibold">
                <span className="tabular-nums text-right">{Math.min(total, 100)}</span>
                <span>risk {total > 100 ? `(${total} points, capped at 100)` : '/ 100'}</span>
              </li>
            </ol>
          ) : <p className="mt-3 text-sm text-ink2">No rule fired: amount, payee, device, place, time and speed all look like this account's normal pattern.</p>}
        </div>
        <div>
          <Eyebrow>Behaviour rules only</Eyebrow>
          <div className={`font-display text-5xl mt-1 ${bandOf(r.behavioral_band).text}`}>{r.behavioral_risk}<span className="text-xl text-muted"> / 100 · {r.behavioral_band}</span></div>
          <p className="text-xs text-muted mt-1 max-w-xs">Device, location, time, speed and network rules — used as the separate behaviour signal in a full case.</p>
          {r.passed_checks?.length > 0 && (
            <div className="mt-6">
              <Eyebrow>Checks that passed</Eyebrow>
              <ul className="mt-2 flex flex-wrap gap-1.5">{r.passed_checks.map((c) => <li key={c.id} className="chip chip-static text-muted"><Check size={11} className="text-teal" />{c.label}</li>)}</ul>
            </div>
          )}
        </div>
      </div>
      <p className="text-xs text-muted mt-6 flex gap-2"><Info size={14} className="shrink-0 mt-0.5" />{r.method_note}</p>
    </>
  )
}

function CompleteDetail({ r, input }) {
  const c = r.components
  return (
    <>
      {r.partial_input_notice && <div className="flex gap-3 items-start note p-4 text-sm"><TriangleAlert size={16} className="text-ochre shrink-0 mt-0.5" />{r.partial_input_notice}</div>}
      <div className="grid sm:grid-cols-3 gap-6 mt-6 items-start">
        <div><Eyebrow>Weighted mean of signals</Eyebrow><div className="display text-4xl tabular-nums">{r.fusion.weighted_score}</div></div>
        <div><Eyebrow>Strongest single signal</Eyebrow><div className="display text-4xl tabular-nums">{r.fusion.strongest_score}<span className="text-base text-muted ml-2 font-sans">{({ message: 'message', url: 'URL', transaction: 'transaction', behavioral: 'behaviour', qr: 'QR code' })[r.fusion.strongest_signal]}</span></div></div>
        <div><Eyebrow>Combined (half of each)</Eyebrow><div className={`display text-4xl tabular-nums ${bandOf(r.band).text}`}>{r.risk_score}</div></div>
      </div>
      <p className="mt-3 text-xs text-muted max-w-prose">Half the score listens to every signal you supplied; half listens to the loudest alarm, so one clear red flag is never averaged away. Nothing in this step is learned from data.</p>
      {r.cross_signal_notes.length > 0 && <ul className="mt-6 space-y-2">{r.cross_signal_notes.map((n, i) => <li key={i} className="font-hand text-2xl text-signal leading-tight flex gap-2 ink-in" style={{ '--d': `${0.4 + i * 0.2}s` }}><CornerDownRight size={18} className="shrink-0 mt-1.5" />{n}</li>)}</ul>}
      {c.qr && <Section title="The QR code — decoded in your browser"><QrSlip r={c.qr} /></Section>}
      {c.message && <Section title="Message evidence" defaultOpen={false}>{input?.text && <div className="mb-8 max-w-3xl"><Exhibit text={input.text} result={c.message} startAt={150} compact /></div>}<MessageDetail r={c.message} text={input?.text} /></Section>}
      {c.url && <Section title={`URL evidence${r.url_source === 'extracted_from_message' ? ' (link extracted from the message)' : r.url_source === 'decoded_from_qr' ? ' (link decoded from the QR code)' : ''}`} defaultOpen={false}><UrlDetail r={c.url} /></Section>}
      {c.transaction && <Section title="Transaction & behaviour evidence" defaultOpen={false}><TxnDetail r={c.transaction} /></Section>}
    </>
  )
}

const KIND = { message: 'Message', url: 'Link', transaction: 'Transaction', complete: 'Full case' }
const EXAMINER = {
  message: (r) => `${r.model.replace(/_/g, ' ')} text model + ask check`,
  url: (r) => `${r.model.replace(/_/g, ' ')} URL model + rules`,
  transaction: () => 'public rule book',
  complete: () => 'combined by fixed formula',
}

function summaryText(r, input) {
  const b = bandOf(r.band)
  const why = []
  if (r.kind === 'message') {
    buildTells(input?.text || '', r).filter((t) => t.kind !== 'safe').forEach((t) => { if (!why.includes(t.label) && why.length < 3) why.push(t.label) })
    if (r.category) why.unshift(r.category.name)
  } else if (r.kind === 'url') {
    why.push(...(r.rule_adjustments || []).slice(0, 2))
    why.push(`domain: ${r.registered_domain || r.host}`)
  } else if (r.kind === 'transaction') {
    why.push(...(r.factors || []).slice(0, 3).map((f) => f.label))
  } else {
    if (r.components?.qr?.headline) why.push(r.components.qr.headline)
    why.push(...(r.cross_signal_notes || []).slice(0, 2))
  }
  return [`ScamShield check: ${b.word.toUpperCase()} (${Math.round(r.risk_score)}/100) - ${b.verdict}.`,
    why.length ? `Why: ${why.join('; ')}.` : '', `What to do: ${r.advisory?.[0] || ''}`,
    'Advisory only - verify through official channels.'].filter(Boolean).join('\n')
}

function CaseHeader({ result, input }) {
  const [copied, setCopied] = useState(false)
  const now = new Date()
  const copy = async () => {
    try { await navigator.clipboard.writeText(summaryText(result, input)); setCopied(true); setTimeout(() => setCopied(false), 1800) } catch { setCopied(false) }
  }
  return (
    <header className="flex flex-wrap items-end justify-between gap-x-8 gap-y-4 pb-5 border-b-[3px] border-double border-ink">
      <div>
        <p className="label">Case {result.history_id ? `No. ${String(result.history_id).padStart(4, '0')}` : 'preview'} · {KIND[result.kind]}</p>
        <h3 className="display text-[2.4rem] md:text-[3rem] mt-2">Examination report</h3>
      </div>
      <div className="flex items-center gap-5 flex-wrap">
        <dl className="typed text-[11px] text-muted grid grid-cols-[auto_auto] gap-x-3 gap-y-0.5">
          <dt>examined</dt><dd className="text-ink">{now.toLocaleString('en-IN', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' })}</dd>
          <dt>examiner</dt><dd className="text-ink">{EXAMINER[result.kind](result)}</dd>
        </dl>
        <button type="button" onClick={copy} className="chip" aria-live="polite">{copied ? <Check size={13} className="text-teal" /> : <Copy size={13} />}{copied ? 'Copied' : 'Copy summary'}</button>
      </div>
    </header>
  )
}

function Lead({ result, input }) {
  const [ref, go] = useInView(0.35)
  if (result.kind === 'complete') {
    return <div ref={ref} className="mt-10 min-h-[360px] md:min-h-[470px]">{go && <Pinboard result={result} />}</div>
  }
  const exhibit = result.kind === 'message' ? <Exhibit text={input?.text || ''} result={result} meta={input?.text ? `${input.text.length} chars` : ''} go={go} />
    : result.kind === 'url' ? <UrlAnatomy result={result} go={go} /> : <TxnSlip txn={input?.txn} result={result} go={go} />
  const marks = result.kind === 'message' ? Math.min(buildTells(input?.text || '', result).length, 9) : 4
  const delay = Math.min(350 + marks * 110 + 250, 1500)  // stamp lands as the last mark finishes; verdict 250 ms later
  return (
    <div ref={ref} className="mt-10 grid lg:grid-cols-[minmax(0,1.35fr)_minmax(0,1fr)] gap-10 lg:gap-14 items-start">
      <div className="lg:pt-2">{exhibit}</div>
      <VerdictPanel result={result} delay={delay} go={go} />
    </div>
  )
}

export default function ResultView({ result, input }) {
  return (
    <article key={result.history_id ?? result.risk_score} className="sheet sheet-in p-6 md:p-12">
      <CaseHeader result={result} input={input} />
      <Lead result={result} input={input} />
      <div className="mt-12 space-y-3">
        {result.kind === 'message' && <MessageDetail r={result} text={input?.text} />}
        {result.kind === 'url' && <UrlDetail r={result} />}
        {result.kind === 'transaction' && <TxnDetail r={result} />}
        {result.kind === 'complete' && <CompleteDetail r={result} input={input} />}
      </div>
      <div className="mt-12"><Advisory items={result.advisory} disclaimer={result.disclaimer} /></div>
      <Provenance p={result.provenance} />
    </article>
  )
}
