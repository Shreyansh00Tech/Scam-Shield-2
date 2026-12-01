import { useEffect, useMemo, useState } from 'react'
import { Eyebrow, Pin, Reveal, SectionTitle } from '../components/ui'
import { api } from '../services/api'

const STATUS = {
  supported: { label: 'Supported', desc: 'sufficient real labelled data' },
  experimental: { label: 'Experimental', desc: 'fewer than 300 real labelled examples' },
  taxonomy_only: { label: 'Taxonomy only', desc: 'in the schema, no real labels' },
}

export default function Atlas() {
  const [data, setData] = useState(null)
  const [filter, setFilter] = useState('all')
  const [err, setErr] = useState(null)
  useEffect(() => { api.taxonomy().then(setData).catch((e) => setErr(e.message)) }, [])
  const groups = useMemo(() => {
    if (!data) return []
    return Object.keys(data.domains).map((d) => ({ id: d, name: data.domains[d], items: data.categories.filter((c) => c.domain === d && (filter === 'all' || c.status === filter)) }))
  }, [data, filter])
  if (err) return <p className="font-mono text-signal">{err}</p>
  if (!data) return <p className="eyebrow">Loading atlas…</p>
  let n = 0
  return (
    <div>
      <Reveal><SectionTitle sub="25 scam categories in three domains. The atlas states plainly which ones the models were actually trained on — and how thin that evidence is.">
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
        Statuses are recomputed from the data on every training run.
      </Reveal>

      <div className="space-y-16">
        {groups.map((g) => g.items.length > 0 && (
          <div key={g.id}>
            <div className="flex items-baseline gap-4 mb-6"><h3 className="font-display text-4xl md:text-5xl">{g.name}</h3><span className="flex-1 rule-thin" /><Eyebrow>{g.items.length} specimens</Eyebrow></div>
            <div className="grid sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-5">
              {g.items.map((c, i) => { n += 1; return (
                <Reveal key={c.id} delay={(i % 4) * 70}>
                  <article className={`h-full border p-5 transition-shadow duration-500 hover:shadow-[var(--shadow-lift)] flex flex-col justify-between min-h-[190px] ${c.status === 'taxonomy_only' ? 'border-dashed border-ink/50 bg-transparent' : 'border-ink/40 bg-paper2 shadow-[var(--shadow-paper)]'}`}>
                    <div className="flex items-start justify-between"><span className="font-display italic text-4xl text-signal/80 leading-none">{String(data.categories.indexOf(c) + 1).padStart(2, '0')}</span><span className="flex items-center gap-2 eyebrow"><Pin status={c.status} />{STATUS[c.status].label}</span></div>
                    <h4 className="font-display text-2xl leading-tight mt-5">{c.name}</h4>
                    <div className="mt-4 pt-3 rule-thin font-mono text-[11px] text-muted leading-relaxed">
                      {c.status === 'taxonomy_only' ? 'no real labels — never claimed as detected' : <>{c.real_samples.toLocaleString()} real labelled messages<br />via {c.modalities.join(' + ') || '—'}</>}
                    </div>
                  </article>
                </Reveal>
              ) })}
            </div>
          </div>
        ))}
      </div>

      <Reveal className="mt-20 grid md:grid-cols-3 gap-6 font-mono text-xs border-t-[1.5px] border-ink pt-6">
        {Object.entries(STATUS).map(([k, v]) => <div key={k} className="flex gap-3 items-start"><Pin status={k} /><div><div className="uppercase tracking-widest">{v.label}</div><div className="text-muted mt-1">{v.desc}</div></div></div>)}
      </Reveal>
    </div>
  )
}
