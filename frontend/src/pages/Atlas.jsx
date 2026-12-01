import { useEffect, useMemo, useRef, useState } from 'react'
import { ArrowRight, LoaderCircle, MapPin, RotateCcw, TriangleAlert } from 'lucide-react'
import AtlasMap, { Placeholdered } from '../atlas/AtlasMap'
import { KIND_LABEL, loadAtlas } from '../atlas/atlasData'
import { Eyebrow, Pin, Reveal, SectionTitle, bandOf, prefersReducedMotion } from '../components/ui'
import { api } from '../services/api'

const STATUS = {
  supported: { label: 'Supported', desc: 'sufficient real labelled data' },
  experimental: { label: 'Experimental', desc: 'fewer than 300 real labelled examples' },
  taxonomy_only: { label: 'Taxonomy only', desc: 'in the schema, no real labels' },
}

const SAMPLES = [
  { label: 'Parcel fee', text: 'India Post: your parcel is on hold at our depot due to an incomplete address. Pay the Rs 25 redelivery fee within 24 hours at indiapost-redelivery.top' },
  { label: 'Blocked KYC', text: 'Dear customer your SBI YONO account will be blocked today. Update your PAN card now: sbi-yono-kyc.xyz/update' },
  { label: 'Hi mum', text: 'Hi mum, this is my new number, my phone broke. Can you message me on WhatsApp when you are free?' },
  { label: 'Debit alert', text: 'Rs 450.00 debited from A/c XX3321 on 25-Nov to VPA dmart@hdfcbank. Avl bal Rs 18,230.11. Not you? Call 18001234567' },
  { label: 'Dinner plans', text: 'Reached home. Are we still on for dinner at 8? I will bring the cake' },
]

function Shares({ t, className = '' }) {
  const parts = [['scam_share', 'bg-signal'], ['spam_share', 'bg-ochre'], ['everyday_share', 'bg-teal']]
  return (
    <div className={`flex h-[5px] w-full overflow-hidden rounded-full bg-ink/10 ${className}`} aria-hidden>
      {parts.map(([k, c]) => (t[k] ?? 0) > 0 && <span key={k} className={`${c} h-full`} style={{ width: `${t[k] * 100}%`, opacity: 0.85 }} />)}
    </div>
  )
}

function Legend({ atlas }) {
  const rows = [['bg-signal', 'reported scam', atlas.counts.scam], ['bg-ochre', 'spam', atlas.counts.spam], ['bg-teal', 'everyday message', atlas.counts.everyday]]
  return (
    <div className="bg-paper/90 border border-ink/45 px-4 py-3 shadow-[var(--shadow-paper)]">
      <ul className="typed text-[10px] uppercase tracking-[0.13em] space-y-1.5">
        {rows.map(([c, l, n]) => (
          <li key={l} className="flex items-center gap-2.5"><i className={`w-2 h-2 ${c} opacity-80`} /><span className="text-ink">{l}</span><span className="text-muted tabular-nums ml-auto pl-4">{n.toLocaleString('en-IN')}</span></li>
        ))}
        <li className="flex items-center gap-2.5 pt-1.5 border-t border-ink/15 text-muted normal-case tracking-[0.04em] text-[10.5px]">
          <svg width="22" height="10" aria-hidden><path d="M1 7 C 6 1, 11 9, 21 3" fill="none" stroke="rgb(var(--ink2))" strokeWidth="1" /><path d="M1 9 C 7 4, 12 10, 21 6" fill="none" stroke="rgb(var(--signal) / .6)" strokeWidth=".8" /></svg>
          contours: messages packed closer
        </li>
      </ul>
    </div>
  )
}

function Cartouche({ atlas }) {
  return (
    <div className="relative max-w-[290px] bg-paper/95 border border-ink/55 px-5 py-4 shadow-[var(--shadow-paper)] pointer-events-none">
      <span className="absolute inset-[3px] border border-ink/25" aria-hidden />
      <p className="display text-[1.75rem] leading-[0.98]">A survey of <span className="tabular-nums">{atlas.n.toLocaleString('en-IN')}</span> real messages</p>
      <p className="mt-2.5 text-[12px] text-ink2 leading-snug">Taken from three public research corpora. Messages that read alike lie close together.</p>
      <p className="mt-2 typed text-[9.5px] uppercase tracking-[0.14em] text-muted">t-SNE of word n-grams · {atlas.territories.length} territories</p>
    </div>
  )
}

function FieldNotes({ loc, atlas, active, setActive, onReset }) {
  const terr = loc.territory
  const v = loc.verdict
  const b = bandOf(v?.band)
  const examine = () => { try { sessionStorage.setItem('ss-prefill', loc.text) } catch { /* ignore */ } window.location.hash = 'desk' }
  return (
    <div className="mt-6 sheet p-6 rise-in" style={{ '--d': '1.35s' }}>
      {terr && !loc.uncharted ? (
        <>
          <h4 className="leading-none"><span className="text-[15px] text-ink2 mr-2">Lands in</span><span className="font-hand text-[2.5rem] text-signal">{terr.name}</span></h4>
          <Shares t={terr} className="mt-4" />
          <p className="mt-2 typed text-[10.5px] text-muted leading-relaxed">
            {terr.size.toLocaleString('en-IN')} messages here · {Math.round(terr.scam_share * 100)}% reported scams{terr.main_category ? ` · mostly ${terr.main_category.toLowerCase()}` : ''}
            <br />most distinctive words: {terr.top_words.slice(0, 5).join(', ')}
          </p>
        </>
      ) : (
        <>
          <h4 className="font-hand text-[2.5rem] leading-none text-ink2">Terra incognita</h4>
          <p className="mt-3 text-sm text-ink2 leading-relaxed">Nothing among the {atlas.n.toLocaleString('en-IN')} real messages reads much like this (the closest is {Math.round((loc.max_similarity || 0) * 100)}% alike), so the map can say little here. The verdict below comes from the classifier and rules alone.</p>
        </>
      )}
      {loc.exact_match && <p className="mt-3 text-sm note px-3 py-2">This exact message is already on file in a public corpus.</p>}
      {v && (
        <div className="mt-5 pt-4 border-t border-ink/20 flex flex-wrap items-center justify-between gap-3">
          <p className="text-sm"><span className={`font-semibold ${b.text}`}>{b.word} · {Math.round(v.risk_score)}</span><span className="text-ink2"> — {b.verdict.toLowerCase()}{v.asks?.length ? `; it wants you to ${v.asks[0].label}` : ''}</span></p>
          <button type="button" className="chip" onClick={examine}>Examine it fully <ArrowRight size={12} /></button>
        </div>
      )}
      {loc.precedents.length > 0 && (
        <div className="mt-6">
          <h5 className="text-[15px] font-semibold">Closest real messages on file</h5>
          <ol className="mt-3 space-y-1">
            {loc.precedents.map((p, i) => (
              <li key={p.id} onMouseEnter={() => setActive(p.id)} onMouseLeave={() => setActive(null)} onFocus={() => setActive(p.id)} onBlur={() => setActive(null)} tabIndex={0}
                className={`grid grid-cols-[1.5rem_1fr] gap-2 py-2.5 px-2 -mx-2 transition-colors cursor-default outline-none ${active === p.id ? 'bg-signal/[.07]' : ''}`}>
                <span className="typed text-[11px] text-signal pt-0.5">{i + 1}</span>
                <div className="min-w-0">
                  <div className="flex items-center gap-2 typed text-[10px] uppercase tracking-[0.12em]">
                    <span className="relative w-14 h-[3px] bg-ink/10 rounded-full overflow-hidden"><span className="absolute inset-y-0 left-0 bg-signal/80" style={{ width: `${Math.round(p.similarity * 100)}%` }} /></span>
                    <span className="text-ink tabular-nums">{Math.round(p.similarity * 100)}% alike</span>
                    <span className={`truncate ${p.kind === 'everyday' ? 'text-teal' : p.kind === 'spam' ? 'text-ochre' : 'text-signal'}`}>{KIND_LABEL[p.kind]}</span>
                  </div>
                  <p className="mt-1 text-[13px] leading-snug text-ink2 line-clamp-3 break-words"><Placeholdered text={p.text} /></p>
                  <p className="mt-0.5 typed text-[9.5px] text-muted truncate">{p.source}</p>
                </div>
              </li>
            ))}
          </ol>
        </div>
      )}
      <button type="button" onClick={onReset} className="mt-5 chip"><RotateCcw size={12} />Survey another message</button>
    </div>
  )
}

function Gazetteer({ atlas, setFocus, onPick }) {
  const list = useMemo(() => [...atlas.territories].sort((a, b) => b.size - a.size), [atlas])
  return (
    <div className="mt-7">
      <h4 className="display text-[1.9rem] leading-none">Gazetteer</h4>
      <p className="mt-2 text-[13px] text-ink2">Every territory on the map, largest first. Point at one to light it up; choose it to travel there.</p>
      <ol className="mt-4 border-y border-ink/25 divide-y divide-ink/10 max-h-[430px] overflow-y-auto pr-1" onMouseLeave={() => setFocus(null)}>
        {list.map((t) => (
          <li key={t.id}>
            <button type="button" onMouseEnter={() => setFocus(t.id)} onFocus={() => setFocus(t.id)} onBlur={() => setFocus(null)} onClick={() => onPick(t)}
              className="w-full text-left py-2.5 group grid grid-cols-[1fr_auto] items-baseline gap-x-3">
              <span className="font-hand text-[1.4rem] leading-none group-hover:text-signal group-focus-visible:text-signal transition-colors">{t.name}</span>
              <span className="typed text-[10px] text-muted tabular-nums">{t.size.toLocaleString('en-IN')} · {Math.round(t.scam_share * 100)}% scam</span>
              <Shares t={t} className="col-span-2 mt-1.5 opacity-70 group-hover:opacity-100 transition-opacity" />
            </button>
          </li>
        ))}
      </ol>
    </div>
  )
}

function ScamAtlas() {
  const [atlas, setAtlas] = useState(null)
  const [atlasErr, setAtlasErr] = useState(null)
  const [text, setText] = useState('')
  const [loc, setLoc] = useState(null)
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState(null)
  const [active, setActive] = useState(null)
  const [focus, setFocus] = useState(null)
  const [editing, setEditing] = useState(true)
  const mapRef = useRef(null)
  const panelRef = useRef(null)

  useEffect(() => { loadAtlas().then(setAtlas).catch((e) => setAtlasErr(e.message)) }, [])

  const survey = async (q) => {
    const body = (q ?? text).trim()
    if (!body) return
    setBusy(true); setErr(null); setActive(null); setFocus(null)
    try {
      const r = await api.atlasLocate(body)
      setLoc({ ...r, text: body, key: Date.now() })
      setEditing(false)
      const el = document.getElementById('atlas-map')
      if (el) {
        const bar = document.querySelector('header')?.getBoundingClientRect().height || 70
        const top = el.getBoundingClientRect().top + window.scrollY - bar - 10
        window.scrollTo({ top, behavior: prefersReducedMotion() ? 'auto' : 'smooth' })
      }
    } catch (e) { setErr(e.message) } finally { setBusy(false) }
  }

  // "Open on the Atlas" from a case report
  useEffect(() => {
    if (!atlas) return
    let s = null
    try { s = sessionStorage.getItem('ss-survey'); sessionStorage.removeItem('ss-survey') } catch { /* ignore */ }
    if (s) { setText(s); survey(s) }
  }, [atlas]) // eslint-disable-line react-hooks/exhaustive-deps

  const reset = () => { setLoc(null); setActive(null); setEditing(true); mapRef.current?.resetView(); setTimeout(() => panelRef.current?.querySelector('textarea')?.focus({ preventScroll: true }), 50) }

  return (
    <section className="grid xl:grid-cols-[minmax(0,1fr)_370px] xl:grid-rows-[auto_1fr] gap-x-10 gap-y-8 items-start">
      <header className="xl:col-start-2 xl:row-start-1">
        <h2 className="display text-[clamp(2.6rem,5.2vw,4.4rem)]">Where every message <em className="text-signal">lives.</em></h2>
        <p className="mt-4 text-ink2 text-[15.5px] leading-relaxed max-w-[60ch]">Every dot is a real message from three public research datasets. Messages that read alike settle near each other, so scams gather into territories of their own while everyday chat keeps to its own shore.</p>
      </header>

      <div className="xl:col-start-1 xl:row-start-1 xl:row-span-2">
        <div id="atlas-map" className="relative sheet bg-paper2/40 w-full" style={{ aspectRatio: '1000 / 926', maxHeight: '86vh', minHeight: 340 }}>
          {atlas ? (
            <>
              <AtlasMap ref={mapRef} atlas={atlas} pin={loc} activePrecedent={active} focusTerritory={loc ? null : focus}
                overlays={[{ id: 'cartouche', corner: 'tl', fade: true, className: 'hidden md:block', node: <Cartouche atlas={atlas} /> },
                  { id: 'legend', corner: 'bl', className: 'hidden sm:block', node: <Legend atlas={atlas} /> }]} />
            </>
          ) : (
            <div className="absolute inset-0 grid place-items-center text-center px-6">
              {atlasErr ? <p className="text-sm text-ink2 flex items-center gap-2"><TriangleAlert size={16} className="text-ochre" />{atlasErr}</p>
                : <p className="font-hand text-3xl text-muted">unrolling the map…</p>}
            </div>
          )}
        </div>
        {atlas && (
          <p className="mt-4 text-[12.5px] text-muted leading-relaxed max-w-[80ch]">
            How it was drawn: each message is cleaned the same way the classifier sees it, turned into word-pair counts (TF-IDF), compressed to 60 dimensions and laid flat with t-SNE.
            Territories are k-means regions of the flat map, named from their most distinctive words. Distances are a picture of resemblance — a pin's position never changes a verdict.
            Hover or tap any dot to read the message behind it.
          </p>
        )}
      </div>

        <aside ref={panelRef} className="xl:col-start-2 xl:row-start-2 xl:sticky xl:top-24">
          {loc && !editing ? (
            <div className="border-[1.5px] border-ink bg-paper px-5 py-4 shadow-[var(--shadow-sheet)] fade-in">
              <div className="flex items-center justify-between gap-3">
                <span className="text-[15px] font-semibold">Surveyed message</span>
                <span className="flex gap-1.5">
                  <button type="button" className="chip" onClick={() => setEditing(true)}>Edit</button>
                  <button type="button" className="chip" onClick={reset}><RotateCcw size={11} />New</button>
                </span>
              </div>
              <p className="mt-2.5 typed text-[12.5px] text-ink2 leading-relaxed line-clamp-3 break-words">{loc.text}</p>
            </div>
          ) : (
          <div className="border-[1.5px] border-ink bg-paper p-6 shadow-[var(--shadow-sheet)]">
            <h3 className="display text-[2.3rem] leading-none">Survey a message</h3>
            <p className="mt-2 text-[13.5px] text-ink2 leading-relaxed">It is placed beside the real messages it reads most like. Nothing you survey here is stored.</p>
            <label htmlFor="survey-input" className="sr-only">Message to survey</label>
            <textarea id="survey-input" value={text} onChange={(e) => setText(e.target.value)} rows={4} maxLength={4000}
              onKeyDown={(e) => { if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) survey() }}
              placeholder="Paste an SMS, WhatsApp text or e-mail…" className="ruled mt-4 w-full bg-transparent border-0 outline-none resize-none font-mono text-[14px] p-0 placeholder:text-muted/60 focus:bg-signal/5 transition-colors" />
            <div className="mt-3 flex flex-wrap gap-1.5">
              {SAMPLES.map((s) => <button key={s.label} type="button" className="chip" onClick={() => { setText(s.text); survey(s.text) }}>{s.label}</button>)}
            </div>
            <button type="button" className="btn w-full justify-center mt-5" disabled={busy || !text.trim() || !atlas} onClick={() => survey()}>
              {busy ? <LoaderCircle size={16} className="animate-spin" /> : <MapPin size={16} />}<span>{busy ? 'Surveying…' : 'Drop the pin'}</span>
            </button>
            {err && <p className="mt-3 text-sm flex gap-2 text-ink2" role="alert"><TriangleAlert size={15} className="text-ochre shrink-0 mt-0.5" />Could not survey this: {err}</p>}
          </div>
          )}
          {atlas && (loc ? <FieldNotes key={loc.key} loc={loc} atlas={atlas} active={active} setActive={setActive} onReset={reset} />
            : <Gazetteer atlas={atlas} setFocus={setFocus} onPick={(t) => mapRef.current?.flyTo(t.x, t.y, 2.6)} />)}
        </aside>
    </section>
  )
}

function SpecimenDrawer() {
  const [data, setData] = useState(null)
  const [filter, setFilter] = useState('all')
  const [err, setErr] = useState(null)
  useEffect(() => { api.taxonomy().then(setData).catch((e) => setErr(e.message)) }, [])
  const groups = useMemo(() => {
    if (!data) return []
    return Object.keys(data.domains).map((d) => ({ id: d, name: data.domains[d], items: data.categories.filter((c) => c.domain === d && (filter === 'all' || c.status === filter)) }))
  }, [data, filter])
  if (err) return <p className="font-mono text-signal">{err}</p>
  if (!data) return <p className="eyebrow">Loading the specimen drawer…</p>
  return (
    <section className="pt-28 md:pt-36">
      <Reveal><SectionTitle sub="25 scam categories in three domains. The drawer states plainly which ones the models were actually trained on — and how thin that evidence is.">
        A specimen drawer of <em className="text-signal">25 scams.</em></SectionTitle></Reveal>

      <Reveal className="flex flex-wrap items-center gap-3 mb-4">
        <button className={`chip ${filter === 'all' ? 'on' : ''}`} onClick={() => setFilter('all')}>All 25</button>
        {Object.entries(STATUS).map(([k, v]) => (
          <button key={k} className={`chip ${filter === k ? 'on' : ''}`} onClick={() => setFilter(k)}><Pin status={k} />{v.label} · {data.status_counts[k]}</button>
        ))}
      </Reveal>
      <Reveal className="mb-14 text-sm text-ink2 max-w-3xl note px-4 py-3">
        A category is <b>supported</b> only when at least 300 real labelled messages back it (here: the IMC 2025 smishing reports).
        Categories with fewer real examples stay <b>experimental</b>, and the rest are listed for completeness but never reported as detected.
        UPI QR "receive money" scams are caught by the QR rule book on the Case Desk, not by this taxonomy. Statuses are recomputed on every training run.
      </Reveal>

      <div className="space-y-16">
        {groups.map((g) => g.items.length > 0 && (
          <div key={g.id}>
            <div className="flex items-baseline gap-4 mb-6"><h3 className="font-display text-4xl md:text-5xl">{g.name}</h3><span className="flex-1 rule-thin" /><Eyebrow>{g.items.length} specimens</Eyebrow></div>
            <div className="grid sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-5">
              {g.items.map((c) => (
                <article key={c.id} className={`h-full border p-5 transition-shadow duration-500 hover:shadow-[var(--shadow-lift)] flex flex-col justify-between min-h-[190px] ${c.status === 'taxonomy_only' ? 'border-dashed border-ink/50 bg-transparent' : 'border-ink/40 bg-paper2 shadow-[var(--shadow-paper)]'}`}>
                  <div className="flex items-start justify-between"><span className="font-display italic text-4xl text-signal/80 leading-none">{String(data.categories.indexOf(c) + 1).padStart(2, '0')}</span><span className="flex items-center gap-2 eyebrow"><Pin status={c.status} />{STATUS[c.status].label}</span></div>
                  <h4 className="font-display text-2xl leading-tight mt-5">{c.name}</h4>
                  <div className="mt-4 pt-3 rule-thin font-mono text-[11px] text-muted leading-relaxed">
                    {c.status === 'taxonomy_only' ? 'no real labels — never claimed as detected' : <>{c.real_samples.toLocaleString()} real labelled messages<br />via {c.modalities.join(' + ') || '—'}</>}
                  </div>
                </article>
              ))}
            </div>
          </div>
        ))}
      </div>

      <Reveal className="mt-20 grid md:grid-cols-3 gap-6 font-mono text-xs border-t-[1.5px] border-ink pt-6">
        {Object.entries(STATUS).map(([k, v]) => <div key={k} className="flex gap-3 items-start"><Pin status={k} /><div><div className="uppercase tracking-widest">{v.label}</div><div className="text-muted mt-1">{v.desc}</div></div></div>)}
      </Reveal>
    </section>
  )
}

export default function Atlas() {
  return (
    <div>
      <ScamAtlas />
      <SpecimenDrawer />
    </div>
  )
}
