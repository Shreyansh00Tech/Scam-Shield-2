import { useEffect, useState } from 'react'
import { Trash2 } from 'lucide-react'
import { Eyebrow, Reveal, SectionTitle, bandOf } from '../components/ui'
import { api } from '../services/api'

export default function Ledger() {
  const [data, setData] = useState(null)
  const [err, setErr] = useState(null)
  const load = () => api.history().then(setData).catch((e) => setErr(e.message))
  useEffect(() => { load() }, [])
  const clear = async () => { await api.clearHistory(); load() }
  if (err) return <p className="font-mono text-signal">{err}</p>
  if (!data) return <p className="eyebrow">Opening the ledger…</p>
  const { items, stats } = data
  return (
    <div>
      <Reveal><SectionTitle sub="Every examination is logged with its inputs redacted first — long digit runs, e-mail addresses and URL query strings never reach the database.">
        The case <em className="text-signal">ledger.</em></SectionTitle></Reveal>

      <Reveal className="grid grid-cols-2 md:grid-cols-4 gap-px bg-ink border-[1.5px] border-ink mb-12">
        {[['Cases logged', stats.total], ['Average risk', stats.average_risk], ['High risk', stats.bands.HIGH || 0], ['Low risk', stats.bands.LOW || 0]].map(([k, v]) => (
          <div key={k} className="bg-paper p-6"><Eyebrow>{k}</Eyebrow><div className="display text-5xl mt-2 tabular-nums">{v}</div></div>
        ))}
      </Reveal>

      <div className="flex justify-between items-center mb-4"><Eyebrow>Most recent first</Eyebrow>{items.length > 0 && <button onClick={clear} className="chip"><Trash2 size={12} />clear ledger</button>}</div>
      {items.length === 0 ? (
        <div className="py-16 text-center">
          <p className="font-hand text-3xl text-muted">No cases yet — examine something at the desk.</p>
          <button className="btn mt-8" onClick={() => { window.location.hash = 'desk'; window.scrollTo({ top: 0 }) }}><span>Open the case desk</span></button>
        </div>
      ) : (
        <ul className="border-t-[1.5px] border-ink font-mono text-sm">
          {items.map((it, i) => {
            const b = bandOf(it.band)
            return (
              <li key={it.id} className="grid grid-cols-[3.2rem_1fr_auto] md:grid-cols-[4rem_7rem_1fr_6rem_8rem] gap-3 md:gap-6 items-center py-3.5 border-b border-ink/15 reveal in hover:bg-ink/[0.04] px-2 transition-colors" style={{ '--d': `${Math.min(i, 12) * 40}ms` }}>
                <span className="text-muted">#{String(it.id).padStart(4, '0')}</span>
                <span className="hidden md:block uppercase tracking-widest text-xs">{it.kind}</span>
                <span className="truncate text-ink2" title={it.preview}>{it.preview || '—'}</span>
                <span className={`${b.text} text-right md:text-left`}><b className="font-display text-3xl not-italic">{Math.round(it.risk_score)}</b> <span className="text-[10px] tracking-widest">{it.band}</span></span>
                <span className="hidden md:block text-xs text-muted text-right">{new Date(it.created_at * 1000).toLocaleString('en-IN', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })}</span>
              </li>
            )
          })}
        </ul>
      )}
    </div>
  )
}
