import { useLayoutEffect, useRef, useState } from 'react'
import { bandOf, useAfter } from './ui'

const URL_RE = /(https?:\/\/[^\s<>"']+|www\.[^\s<>"']+|\b(?:[a-z0-9](?:[a-z0-9-]*[a-z0-9])?\.)+(?:com|net|org|info|biz|io|co|app|dev|xyz|top|online|site|live|shop|store|click|link|me|ly|cc|tk|ml|icu|cfd|sbs|bond|cyou|vip|buzz|support|work|zip|in|uk|us|ru|cn|gov|edu|ac|sbi|bank|pay|help|care|services|today|gle|to)\b(?:\/[^\s<>"']*)?)/gi
const esc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')

function findAll(text, phrase) {
  const words = phrase.trim().split(/\s+/).map(esc)
  if (!words.length || !words[0]) return []
  const re = new RegExp(`(?<![\\p{L}\\p{N}])${words.join('[\\s\\W]{1,3}')}(?![\\p{L}\\p{N}])`, 'giu')
  const out = []
  let m
  while ((m = re.exec(text))) { out.push([m.index, m.index + m[0].length]); if (out.length > 3) break }
  return out
}

/** Map a message analysis onto spans of the ORIGINAL text: links, lexicon signals, and the words with the largest SHAP pull. */
export function buildTells(text, r) {
  if (!text || !r) return []
  const cands = []
  const embedded = r.embedded_urls || []
  let m
  URL_RE.lastIndex = 0
  while ((m = URL_RE.exec(text))) {
    const raw = m[0].replace(/[.,);\]]+$/, '')
    const hit = embedded.find((u) => u.host && raw.toLowerCase().includes(u.host.replace(/^www\./, ''))) || embedded.find((u) => raw.toLowerCase().includes((u.registered_domain || '~~')))
    const safe = hit && hit.predicted_class === 'legitimate'
    const label = hit ? (safe ? `official link · ${hit.registered_domain || hit.host}` : hit.predicted_class === 'suspicious_unknown' ? 'short link — destination hidden' : `unofficial link · risk ${Math.round(hit.risk_score)}`) : 'link'
    cands.push({ s: m.index, e: m.index + raw.length, kind: safe ? 'safe' : 'link', label, prio: 3 })
  }
  for (const sg of r.signals || []) {
    for (const ph of sg.matches || []) for (const [s, e] of findAll(text, ph)) cands.push({ s, e, kind: 'scam', label: sg.label, prio: 2 })
  }
  for (const c of (r.explanation?.contributions || [])) {
    if (c.aggregate || !c.term || /token|officiallink|unknownlink|shortlink/.test(c.term) || Math.abs(c.shap) < 0.15) continue
    const pos = c.shap > 0
    for (const [s, e] of findAll(text, c.term).slice(0, 1)) {
      cands.push({ s, e, kind: pos ? 'scam' : 'safe', label: pos ? `“${c.term}” weighs toward scam (+${c.shap.toFixed(2)})` : `“${c.term}” reads as routine (${c.shap.toFixed(2)})`, prio: 1, w: Math.abs(c.shap) })
    }
  }
  cands.sort((a, b) => a.s - b.s || b.prio - a.prio || (b.e - b.s) - (a.e - a.s))
  const kept = []
  for (const c of cands) {
    const clash = kept.find((k) => c.s < k.e && k.s < c.e)
    if (!clash) kept.push(c)
    else if (c.prio > clash.prio) kept.splice(kept.indexOf(clash), 1, c)
  }
  // keep the most informative marks: links first, then lexicon signals, then the strongest SHAP words
  const rank = (a, b) => b.prio - a.prio || (b.w || 0) - (a.w || 0) || a.s - b.s
  const top = kept.filter((k) => k.kind !== 'safe').sort(rank).slice(0, 6)
    .concat(kept.filter((k) => k.kind === 'safe').sort(rank).slice(0, 3)).sort((a, b) => a.s - b.s)
  return top.map((k, i) => ({ ...k, n: i + 1 }))
}

function Paperclip() {
  return (
    <svg className="absolute -top-5 left-8 w-6 h-14 text-ink2" viewBox="0 0 24 56" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" aria-hidden>
      <path d="M7 20V9a5 5 0 0 1 10 0v34a7 7 0 0 1-14 0V16" />
    </svg>
  )
}

/** Scanner travels only over the quoted text (top of the sheet to the bottom of the paragraph). */
function useScanHeight() {
  const ref = useRef(null)
  const [h, setH] = useState(160)
  useLayoutEffect(() => { if (ref.current) setH(ref.current.offsetTop + ref.current.offsetHeight + 6) }, [])
  return [ref, h]
}

/** The submitted text, re-set as an exhibit: one scanner pass, then a highlighter over each tell, with numbered margin notes. */
export function Exhibit({ text, result, label = 'Exhibit A', meta, startAt = 300, stagger = 0.11, compact = false, go = true }) {
  const tells = buildTells(text, result)
  const on = useAfter(startAt, result?.history_id ?? text, go)
  const [ref, h] = useScanHeight()
  const parts = []
  let at = 0
  tells.forEach((t, i) => {
    if (t.s > at) parts.push(<span key={`t${i}`}>{text.slice(at, t.s)}</span>)
    parts.push(
      <mark key={`m${i}`} className={`mark mark-${t.kind} ${on ? 'on' : ''}`} style={{ '--d': `${i * stagger}s` }}>
        {text.slice(t.s, t.e)}<sup>{t.n}</sup>
      </mark>,
    )
    at = t.e
  })
  parts.push(<span key="tail">{text.slice(at)}</span>)
  const notes = []
  for (const t of tells) {
    const ex = notes.find((n) => n.label === t.label)
    if (ex) ex.ns.push(t.n); else notes.push({ label: t.label, ns: [t.n], kind: t.kind })
  }
  return (
    <figure className="relative">
      <div className="relative bg-paper2 border border-ink/25 px-6 md:px-8 pt-10 pb-7 shadow-[var(--shadow-paper)] overflow-hidden">
        <Paperclip />
        <figcaption className="absolute top-3 left-16 right-5 flex justify-between gap-3 label"><span className="truncate">{label}</span><span className="hidden sm:inline whitespace-nowrap">{meta}</span></figcaption>
        {go && <div className="pointer-events-none absolute left-0 right-0 top-0 h-[2px] bg-signal shadow-[0_0_18px_4px_rgb(var(--signal)/.35)] scan-once" style={{ '--scan-h': `${h}px` }} aria-hidden />}
        <p ref={ref} className={`typed ${compact ? 'text-[14px] leading-[2.1]' : 'text-[15px] md:text-[16px] leading-[2.15]'} whitespace-pre-wrap break-words`}>{parts}</p>
        {notes.length > 0 && (
          <ol className="mt-5 pt-4 border-t border-dashed border-ink/25 grid sm:grid-cols-2 gap-x-6 gap-y-1.5" aria-label="Annotations">
            {notes.map((n, i) => (
              <li key={n.label} className={`flex items-baseline gap-2 font-hand text-[1.3rem] leading-tight ${n.kind === 'safe' ? 'text-teal' : 'text-signal'} ${on ? 'ink-in' : 'opacity-0'}`} style={{ '--d': `${0.2 + i * stagger}s` }}>
                <span className="typed text-[10px] tracking-wider shrink-0 translate-y-[-2px]">{n.ns.join(',')}</span>{n.label}
              </li>
            ))}
          </ol>
        )}
        {tells.length === 0 && <p className={`mt-4 font-hand text-xl text-teal ${on ? 'ink-in' : 'opacity-0'}`}>No tells marked in the text.</p>}
      </div>
    </figure>
  )
}

/** URL dissected into its parts with the cue found in each. */
export function UrlAnatomy({ result, startAt = 350, go = true }) {
  const a = result.anatomy || {}
  const f = result.features || {}
  const on = useAfter(startAt, result.history_id ?? result.host, go)
  const isIp = !!f.has_ip_host
  const domainLabel = a.domain?.slice(0, a.domain.length - (a.tld ? a.tld.length + 1 : 0)) || a.domain
  const cues = []
  const add = (part, kind, label) => cues.push({ part, kind, label, n: cues.length + 1 })
  if (isIp) add('domain', 'scam', 'raw IP address instead of a name')
  else if (result.reputable_domain) add('domain', 'safe', `${a.domain} — on the offline reputation list`)
  else if (a.brand_in_domain) add('domain', 'scam', 'brand name inside an unofficial domain')
  else if (a.free_hosting) add('domain', 'scam', 'free hosting platform anyone can publish on')
  if (a.brand_in_sub && !result.reputable_domain) add('sub', 'scam', `“${a.brands?.[0] || 'brand'}” borrowed as a subdomain`)
  if (a.risky_tld && !isIp) add('tld', 'scam', `high-abuse ending .${a.tld}`)
  if (f.is_shortener) add('domain', 'link', 'short link — real destination hidden')
  if (f.has_exec_ext) add('path', 'scam', 'downloads an app / executable')
  else if (a.keywords?.length) add('path', 'scam', `phishing words: ${a.keywords.slice(0, 3).join(', ')}`)
  if (a.port) add('port', 'scam', `unusual port :${a.port}`)
  const cue = (part) => cues.filter((c) => c.part === part)
  const Seg = ({ part, children, className = '' }) => {
    const cs = cue(part)
    if (!children) return null
    if (!cs.length) return <span className={className}>{children}</span>
    const c = cs[0]
    return <mark className={`mark mark-${c.kind} ${on ? 'on' : ''} ${className}`} style={{ '--d': `${(c.n - 1) * 0.14}s` }}>{children}<sup>{cs.map((x) => x.n).join(',')}</sup></mark>
  }
  return (
    <figure className="relative">
      <div className="relative bg-paper2 border border-ink/25 px-6 md:px-8 pt-10 pb-7 shadow-[var(--shadow-paper)] overflow-hidden">
        <Paperclip />
        <figcaption className="absolute top-3 left-16 right-5 flex justify-between gap-3 label"><span className="truncate">Exhibit A · link</span><span className="hidden sm:inline whitespace-nowrap">never opened</span></figcaption>
        <p className="typed text-[17px] md:text-[20px] leading-[2] break-all">
          <span className="text-muted">{a.scheme ? `${a.scheme}://` : ''}{a.www ? 'www.' : ''}</span>
          {a.subdomain && <><Seg part="sub" className="text-ink2">{a.subdomain}</Seg><span className="text-muted">.</span></>}
          <Seg part="domain" className="font-semibold">{isIp ? a.domain : domainLabel}</Seg>
          {!isIp && a.tld && <><span>.</span><Seg part="tld" className="font-semibold">{a.tld}</Seg></>}
          {a.port && <Seg part="port">{`:${a.port}`}</Seg>}
          <Seg part="path" className="text-ink2">{a.path && a.path !== '/' ? a.path : ''}</Seg>
          {a.query && <span className="text-muted">?{a.query.length > 40 ? `${a.query.slice(0, 40)}…` : a.query}</span>}
        </p>
        <div className="mt-4 grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 typed text-[11px] text-muted">
          <span>domain</span><span className="text-ink">{a.domain}</span>
          {a.subdomain && <><span>subdomain</span><span className="text-ink">{a.subdomain}</span></>}
        </div>
        {cues.length > 0 && (
          <ol className="mt-5 pt-4 border-t border-dashed border-ink/25 grid sm:grid-cols-2 gap-x-6 gap-y-1.5">
            {cues.map((c, i) => (
              <li key={c.n} className={`flex items-baseline gap-2 font-hand text-[1.3rem] leading-tight ${c.kind === 'safe' ? 'text-teal' : 'text-signal'} ${on ? 'ink-in' : 'opacity-0'}`} style={{ '--d': `${0.25 + i * 0.18}s` }}>
                <span className="typed text-[10px] tracking-wider shrink-0 translate-y-[-2px]">{c.n}</span>{c.label}
              </li>
            ))}
          </ol>
        )}
      </div>
    </figure>
  )
}

// which slip line each rule marks
const RULE_ROW = { amount_vs_usual: 'amount', balance_drain: 'amount', thin_history: 'amount', risky_merchant: 'method', night_time: 'time', new_device: 'device',
  new_payee: 'payee', takeover_pattern: 'payee', unusual_location: 'distance', is_foreign: 'distance', far_from_home: 'distance', velocity: 'velocity', network_risk: 'device' }

/** The transaction re-set as a receipt, with the lines a rule fired on marked. */
export function TxnSlip({ txn, result, startAt = 350, go = true }) {
  const on = useAfter(startAt, result.history_id ?? txn?.amount, go)
  if (!txn) return null
  const factors = result.factors || []
  const flagged = new Set(factors.map((f) => RULE_ROW[f.id]).filter(Boolean))
  const rows = [
    ['amount', 'Amount', `₹${Number(txn.amount).toLocaleString('en-IN')}`, result.derived?.amount_ratio != null ? `${result.derived.amount_ratio.toFixed(1)}× usual` : ''],
    ['method', 'Method', txn.payment_method, txn.merchant_category.replace(/_/g, ' ')],
    ['time', 'Time', `${String(txn.hour).padStart(2, '0')}:00`, ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'][txn.day_of_week] || ''],
    ['device', 'Device', txn.device_type, txn.new_device ? 'never seen before' : 'known'],
    ['payee', 'Payee', txn.new_payee ? 'first-time payee' : 'paid before', ''],
    ['distance', 'Location', `${txn.distance_km} km from home`, txn.is_foreign ? 'abroad' : txn.unusual_location ? 'unusual' : ''],
    ['velocity', 'Velocity', `${txn.txn_count_1h} in last hour`, `${txn.txn_count_24h} in 24 h`],
  ]
  let k = 0
  return (
    <figure className="relative">
      <div className="relative bg-paper2 border border-ink/25 px-6 md:px-8 pt-10 pb-6 shadow-[var(--shadow-paper)]">
        <Paperclip />
        <figcaption className="absolute top-3 left-16 right-5 flex justify-between gap-3 label"><span className="truncate">Exhibit A · transaction slip</span><span className="hidden sm:inline whitespace-nowrap">checked against {result.rules_total || 13} rules</span></figcaption>
        <dl className="typed text-[14px]">
          {rows.map(([id, name, v, sub]) => {
            const flag = flagged.has(id)
            const n = flag ? ++k : null
            return (
              <div key={id} className="grid grid-cols-[6.5rem_1fr_auto] gap-3 py-2 border-b border-dashed border-ink/20 items-baseline">
                <dt className="text-muted text-[11px] uppercase tracking-[0.14em]">{name}</dt>
                <dd>{flag ? <mark className={`mark mark-scam ${on ? 'on' : ''}`} style={{ '--d': `${(n - 1) * 0.2}s` }}>{v}<sup>{n}</sup></mark> : v}</dd>
                <dd className="text-[11px] text-muted text-right">{sub}</dd>
              </div>
            )
          })}
        </dl>
        {factors.length > 0 && (
          <ul className="mt-4 flex flex-wrap gap-x-5 gap-y-1">
            {factors.slice(0, 6).map((f, i) => <li key={f.id} className={`font-hand text-xl text-signal ${on ? 'ink-in' : 'opacity-0'}`} style={{ '--d': `${0.3 + i * 0.15}s` }}>+{f.points} {f.label.toLowerCase()}</li>)}
          </ul>
        )}
      </div>
    </figure>
  )
}

export function verdictLine(result) {
  return bandOf(result.band).verdict
}
