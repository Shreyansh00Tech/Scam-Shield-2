import { useCallback, useEffect, useRef, useState } from 'react'
import { FileSearch, LoaderCircle, Link2, MessageSquareText, Landmark, Layers, Zap, Lock, Sigma, Tag, TriangleAlert, ScanText } from 'lucide-react'
import ScreenshotDesk from '../screenshot/ScreenshotDesk'
import Hero from '../components/Hero'
import Marquee from '../components/Marquee'
import ResultView from '../components/ResultView'
import { DEFAULT_TXN, MessageForm, TxnForm, UrlForm } from '../components/Forms'
import { Eyebrow, Reveal, SectionTitle, prefersReducedMotion } from '../components/ui'
import { api } from '../services/api'

const TABS = [
  { id: 'quick', label: 'Quick check', icon: Zap },
  { id: 'screenshot', label: 'Screenshot', icon: ScanText },
  { id: 'message', label: 'Message', icon: MessageSquareText },
  { id: 'url', label: 'URL', icon: Link2 },
  { id: 'transaction', label: 'Transaction', icon: Landmark },
  { id: 'complete', label: 'Full case', icon: Layers },
]

const isBareLink = (t) => /^\S+\.\S+$/.test(t.trim()) && !/\s/.test(t.trim())
const STEPS = ['Reading the words', 'Checking links offline', 'Scoring with trained models', 'Computing SHAP values']

function Scanning() {
  const [i, setI] = useState(0)
  useEffect(() => { const t = setInterval(() => setI((n) => (n + 1) % STEPS.length), 650); return () => clearInterval(t) }, [])
  return (
    <div className="absolute inset-0 z-20 pointer-events-none overflow-hidden" aria-live="polite">
      <div className="absolute inset-0 bg-paper/55 backdrop-blur-[1px] fade-in" />
      <div className="absolute left-0 right-0 h-[2px] bg-signal scanline shadow-[0_0_16px_3px_rgb(var(--signal)/.35)]" style={{ animationDuration: '1.6s' }} />
      <div className="absolute bottom-6 left-1/2 -translate-x-1/2 font-mono text-xs tracking-[0.18em] uppercase bg-paper border border-ink px-4 py-2 fade-in">
        <span key={i} className="inline-block fade-in">{STEPS[i]}</span><span className="caret">_</span>
      </div>
    </div>
  )
}

const imageFrom = (list) => [...(list || [])].map((i) => (i.getAsFile ? (i.type.startsWith('image/') ? i.getAsFile() : null) : i.type?.startsWith('image/') ? i : null)).find(Boolean)

function QuickForm({ value, onChange, onImage }) {
  const t = value.trim()
  const mode = !t ? null : isBareLink(t) ? 'link' : 'message'
  return (
    <div>
      <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
        <label htmlFor="quick-input" className="label">Paste anything suspicious — an SMS, WhatsApp text, e-mail or just a link</label>
        {mode && <span key={mode} className="chip whitespace-nowrap cursor-default hover:bg-transparent hover:text-ink fade-in">{mode === 'link' ? <Link2 size={11} /> : <MessageSquareText size={11} />}{mode === 'link' ? 'reading as a link' : 'reading as a message'}</span>}
      </div>
      <textarea id="quick-input" value={value} onChange={(e) => onChange(e.target.value)} rows={5} maxLength={4000}
        onPaste={(e) => { const f = imageFrom(e.clipboardData?.items); if (f) { e.preventDefault(); onImage(f) } }}
        onDragOver={(e) => e.preventDefault()} onDrop={(e) => { const f = imageFrom(e.dataTransfer?.files); if (f) { e.preventDefault(); onImage(f) } }}
        placeholder="e.g. Dear customer, your KYC has expired. Update now at sbi-kyc-update.xyz…"
        className="ruled w-full bg-transparent border-0 outline-none resize-none font-mono text-[15px] p-0 placeholder:text-muted/60 focus:bg-signal/5 transition-colors" />
      <p className="eyebrow mt-2 normal-case tracking-wider">Links inside a message are checked too — offline, never opened. Digits are masked before anything is stored. Got a screenshot? Paste it right here.</p>
    </div>
  )
}

function Include({ on, setOn, label, children }) {
  return (
    <div className={`border-[1.5px] p-5 md:p-6 transition-all ${on ? 'border-ink bg-paper' : 'border-dashed border-ink/30 opacity-60'}`}>
      <label className="flex items-center gap-3 cursor-pointer mb-5 select-none">
        <input type="checkbox" checked={on} onChange={(e) => setOn(e.target.checked)} className="w-4 h-4 accent-[rgb(var(--signal))]" />
        <span className="eyebrow text-ink">{label}</span>
      </label>
      {on && children}
    </div>
  )
}

export default function Desk() {
  const [tab, setTab] = useState('quick')
  const [quick, setQuick] = useState('')
  const [message, setMessage] = useState('')
  const [url, setUrl] = useState('')
  const [txn, setTxn] = useState(DEFAULT_TXN)
  const [inc, setInc] = useState({ message: true, url: true, transaction: true })
  const [cases, setCases] = useState([])
  const [result, setResult] = useState(null)
  const [lastInput, setLastInput] = useState(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState(null)
  const [shot, setShot] = useState(null)
  const deskRef = useRef(null)
  const resRef = useRef(null)

  useEffect(() => { api.demoCases().then((d) => setCases(d.cases)).catch(() => {}) }, [])
  // "Examine it fully" from the Atlas
  useEffect(() => {
    let p = null
    try { p = sessionStorage.getItem('ss-prefill'); sessionStorage.removeItem('ss-prefill') } catch { /* ignore */ }
    if (p) { setTab('quick'); setQuick(p); setTimeout(() => deskRef.current?.scrollIntoView({ behavior: prefersReducedMotion() ? 'auto' : 'smooth' }), 120) }
  }, [])

  const run = async (override) => {
    setBusy(true); setError(null)
    const t = override?.tab || tab
    try {
      const m = override ? override.message : message, u = override ? override.url : url, x = override ? override.txn : txn
      let r
      if (t === 'screenshot') {
        r = await api.analyzeComplete({ message: m || null, qr: override?.qr || null })
        setLastInput({ text: m || null, url: null, txn: null, qr: override?.qr || null })
      }
      else if (t === 'quick') {
        const link = isBareLink(quick)
        r = link ? await api.analyzeUrl(quick.trim()) : await api.analyzeMessage(quick)
        setLastInput({ text: link ? null : quick, url: link ? quick.trim() : null, txn: null })
      }
      else if (t === 'message') r = await api.analyzeMessage(m)
      else if (t === 'url') r = await api.analyzeUrl(u)
      else if (t === 'transaction') r = await api.analyzeTransaction(x)
      else {
        r = await api.analyzeComplete({
          message: override ? m : inc.message && m.trim() ? m : null,
          url: override ? u : inc.url && u.trim() ? u : null,
          transaction: override ? x : inc.transaction ? x : null,
        })
      }
      if (t !== 'quick' && t !== 'screenshot') setLastInput({ text: t === 'message' || t === 'complete' ? m : null, url: u, txn: x })
      setResult(r)
      setTimeout(() => resRef.current?.scrollIntoView({ behavior: prefersReducedMotion() ? 'auto' : 'smooth', block: 'start' }), 80)
    } catch (e) { setError(e.message); setResult(null) }
    finally { setBusy(false) }
  }

  const examineShot = useCallback((text, qr) => run({ tab: 'screenshot', message: text, qr }), []) // eslint-disable-line react-hooks/exhaustive-deps
  const takeImage = (f) => { setShot(f); setTab('screenshot'); setResult(null); setError(null) }

  const openCase = (c) => {
    const m = c.message || '', u = c.url || '', x = c.transaction || DEFAULT_TXN
    setTab('complete'); setMessage(m); setUrl(u); setTxn(x)
    setInc({ message: !!c.message, url: !!c.url, transaction: !!c.transaction })
    run({ tab: 'complete', message: c.message || null, url: c.url || null, txn: c.transaction || null })
  }

  const canRun = tab === 'quick' ? quick.trim() : tab === 'message' ? message.trim() : tab === 'url' ? url.trim() : tab === 'transaction' ? txn.amount > 0 : (inc.message && message.trim()) || (inc.url && url.trim()) || inc.transaction

  return (
    <div>
      <Hero onStart={() => { setTab('quick'); deskRef.current?.scrollIntoView({ behavior: 'smooth' }); setTimeout(() => document.getElementById('quick-input')?.focus({ preventScroll: true }), 700) }}
        onScreenshot={() => { setTab('screenshot'); setResult(null); setError(null); deskRef.current?.scrollIntoView({ behavior: 'smooth' }) }} />
      <Marquee />

      <section ref={deskRef} className="pt-24 md:pt-32 scroll-mt-16">
        <SectionTitle sub="Paste what you received. One signal is enough; add the link or the payment too and the fusion layer cross-checks them — and says so when it only saw part of the picture.">
          Lay the evidence <em className="text-signal">on the table.</em></SectionTitle>

        {cases.length > 0 && (
          <div className="mb-14">
            <p className="text-[15px] text-ink2 mb-5">Or open a prepared case file <span className="text-muted">— example inputs, scored live exactly like anything you type.</span></p>
            <div className="flex gap-5 overflow-x-auto hide-scroll snap-x pb-6 pt-4 -mx-5 px-5 md:mx-0 md:px-0 md:flex-wrap md:overflow-visible">
              {cases.map((c, i) => (
                <button key={c.id} onClick={() => openCase(c)} className="lift-host snap-start shrink-0 w-[250px] text-left" style={{ '--hr': `${i % 2 ? 0.5 : -0.5}deg` }}>
                  <span className="lift block relative bg-paper2 border border-ink/35 px-5 pt-5 pb-5 shadow-[var(--shadow-paper)]" style={{ transform: `rotate(${(i % 3 - 1) * 0.6}deg)` }}>
                    <span className="absolute -top-[13px] left-4 h-[13px] w-24 bg-paper2 border border-b-0 border-ink/35 rounded-t-[7px]" aria-hidden />
                    <span className="label block">File {String(i + 1).padStart(2, '0')}</span>
                    <span className="display block text-[1.7rem] leading-[1.05] mt-2">{c.title}</span>
                    <span className="block text-[13px] text-ink2 mt-2 leading-snug">{c.blurb}</span>
                  </span>
                </button>
              ))}
            </div>
          </div>
        )}

        <Reveal>
          <div className="flex gap-1.5 pl-2 overflow-x-auto hide-scroll">
            {TABS.map((t) => { const I = t.icon; return (
              <button key={t.id} className={`tab shrink-0 flex items-center gap-2 ${tab === t.id ? 'on' : ''}`} onClick={() => { setTab(t.id); setResult(null); setError(null) }}><I size={14} />{t.label}</button>
            ) })}
          </div>
          <div className="folder p-6 md:p-10">
            {busy && tab !== 'screenshot' && <Scanning />}
            <div key={tab} className="tab-panel">
            {tab === 'quick' && <QuickForm value={quick} onChange={setQuick} onImage={takeImage} />}
            {tab === 'screenshot' && <ScreenshotDesk file={shot} onFileUsed={() => setShot(null)} onExamine={examineShot} examining={busy} />}
            {tab === 'message' && <MessageForm value={message} onChange={setMessage} />}
            {tab === 'url' && <UrlForm value={url} onChange={setUrl} />}
            {tab === 'transaction' && <TxnForm value={txn} onChange={setTxn} />}
            {tab === 'complete' && (
              <div className="space-y-5">
                <Include on={inc.message} setOn={(v) => setInc({ ...inc, message: v })} label="Message evidence"><MessageForm value={message} onChange={setMessage} /></Include>
                <Include on={inc.url} setOn={(v) => setInc({ ...inc, url: v })} label="URL evidence (leave blank to use a link found in the message)"><UrlForm value={url} onChange={setUrl} /></Include>
                <Include on={inc.transaction} setOn={(v) => setInc({ ...inc, transaction: v })} label="Transaction & behaviour evidence"><TxnForm value={txn} onChange={setTxn} /></Include>
              </div>
            )}
            </div>
            <div className={`mt-9 flex flex-wrap items-center gap-5 ${tab === 'screenshot' && !error ? 'hidden' : ''}`}>
              {tab !== 'screenshot' && <button className="btn" disabled={busy || !canRun} onClick={() => run()}>
                {busy ? <LoaderCircle size={16} className="animate-spin" /> : <FileSearch size={16} />}<span>{busy ? 'Examining…' : tab === 'quick' ? 'Check it' : 'Examine evidence'}</span>
              </button>}
              {error && <span className="note px-3 py-2 text-sm flex items-center gap-2" role="alert"><TriangleAlert size={15} className="text-ochre" />Could not examine this: {error}. Check that the API is running, then try again.</span>}
            </div>
          </div>
        </Reveal>

        <div ref={resRef} className="scroll-mt-24 mt-16 min-h-[40px]">
          {result && <ResultView result={result} input={lastInput} />}
        </div>
      </section>

      <section className="pt-28 md:pt-40 pb-10 grid md:grid-cols-[0.9fr_1.1fr] gap-10 md:gap-16 items-start">
        <h2 className="display text-[clamp(2.6rem,5.5vw,4.75rem)] md:sticky md:top-32">Three promises the <em className="text-signal">interface keeps.</em></h2>
        <ul className="border-t border-ink">
          {[
            [Lock, 'Links are never opened. Screenshots never leave your browser.', 'URLs are judged by their shape — length, entropy, look-alike brands, endings, shorteners — plus an offline list of well-known domains; no request is ever sent to a submitted address. A screenshot is read and its QR code decoded inside the page; only the recovered text is examined.'],
            [Sigma, 'Explanations are computed, not written.', 'Every bar and every marked word comes from an exact SHAP value (TreeSHAP or linear SHAP), checked against the shap library when the models are trained.'],
            [Tag, 'Labels are honest.', 'Each of the 25 scam categories is tagged supported, experimental or taxonomy-only from real labelled data. Payments are checked by a published rule book, because no real transaction data exists to train on.'],
          ].map(([Icon, h, p]) => (
            <li key={h} className="grid grid-cols-[2.25rem_1fr] gap-4 py-8 border-b border-ink/20">
              <Icon size={22} strokeWidth={1.5} className="text-signal mt-1.5" />
              <div><h3 className="display text-[2rem] leading-tight">{h}</h3><p className="mt-3 text-ink2 leading-relaxed max-w-[56ch]">{p}</p></div>
            </li>
          ))}
        </ul>
      </section>
    </div>
  )
}
