import { CartesianGrid, Legend, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { Eyebrow } from '../components/ui'

export const C = { signal: 'rgb(var(--signal))', teal: 'rgb(var(--teal))', ochre: 'rgb(var(--ochre))', ink: 'rgb(var(--ink))', muted: 'rgb(var(--muted))' }
const SERIES = [C.signal, C.teal, C.ochre, C.ink, C.muted]
const tip = { contentStyle: { background: 'rgb(var(--paper))', border: '1.5px solid rgb(var(--ink))', borderRadius: 0, fontFamily: 'JetBrains Mono Variable, monospace', fontSize: 11 }, labelStyle: { color: C.muted } }
const axis = { stroke: C.ink, tick: { fill: C.muted, fontSize: 11, fontFamily: 'JetBrains Mono Variable, monospace' } }

export function MetricTable({ rows, cols, best }) {
  return (
    <div className="overflow-x-auto">
      <table className="w-full font-mono text-sm min-w-[560px]">
        <thead><tr className="border-b-[1.5px] border-ink text-left">
          <th className="py-2 pr-4 eyebrow font-normal">Model</th>{cols.map((c) => <th key={c.k} className="py-2 px-3 eyebrow font-normal text-right">{c.label}</th>)}
        </tr></thead>
        <tbody>{rows.map((r) => (
          <tr key={r.name} className={`border-b border-ink/15 ${r.name === best ? 'bg-signal/10 font-bold' : ''}`}>
            <td className="py-3 pr-4">{r.name.replace(/_/g, ' ')}{r.name === best && <span className="ml-3 chip chip-static border-signal/60 text-signal py-0.5">selected on validation</span>}</td>
            {cols.map((c) => <td key={c.k} className="py-3 px-3 text-right tabular-nums">{c.f ? c.f(r[c.k]) : r[c.k]?.toFixed(3)}</td>)}
          </tr>))}</tbody>
      </table>
    </div>
  )
}

export function PRChart({ models, yMin = 0 }) {
  const names = Object.keys(models)
  // merge on recall grid
  const grid = Array.from({ length: 41 }, (_, i) => i / 40)
  const data = grid.map((rc) => {
    const row = { recall: +rc.toFixed(3) }
    names.forEach((n) => {
      const { recall, precision } = models[n].pr_curve
      let best = null
      for (let i = 0; i < recall.length; i++) if (recall[i] >= rc) best = Math.max(best ?? 0, precision[i])
      row[n] = best
    })
    return row
  })
  return (
    <div className="h-[320px]">
      <ResponsiveContainer>
        <LineChart data={data} margin={{ left: -10, right: 10, top: 10 }}>
          <CartesianGrid stroke="rgb(var(--ink) / .12)" vertical={false} />
          <XAxis dataKey="recall" type="number" domain={[0, 1]} ticks={[0, 0.25, 0.5, 0.75, 1]} {...axis} label={{ value: 'recall', position: 'insideBottomRight', offset: -4, fill: C.muted, fontSize: 11 }} />
          <YAxis domain={[yMin, 1]} ticks={yMin ? [yMin, (yMin + 1) / 2, 1] : [0, 0.25, 0.5, 0.75, 1]} allowDataOverflow {...axis} />
          <Tooltip {...tip} formatter={(v) => (v == null ? '—' : Number(v).toFixed(3))} />
          <Legend wrapperStyle={{ fontFamily: 'JetBrains Mono Variable', fontSize: 11 }} />
          {names.map((n, i) => <Line key={n} type="monotone" dataKey={n} stroke={SERIES[i % SERIES.length]} strokeWidth={2} dot={false} connectNulls isAnimationActive animationDuration={1400} />)}
        </LineChart>
      </ResponsiveContainer>
    </div>
  )
}

export function Confusion({ m, labels = ['legit', 'fraud'], title }) {
  const grid = m.tn !== undefined ? [[m.tn, m.fp], [m.fn, m.tp]] : m
  const max = Math.max(...grid.flat())
  return (
    <div>
      {title && <Eyebrow className="mb-3">{title}</Eyebrow>}
      <div className="inline-grid gap-1" style={{ gridTemplateColumns: `auto repeat(${grid.length}, minmax(52px, 1fr))` }}>
        <span />{labels.map((l) => <span key={l} className="eyebrow text-center pb-1 normal-case tracking-wide">{l.replace('_', ' ')}</span>)}
        {grid.map((row, i) => (<div key={i} className="contents">
          <span className="eyebrow pr-3 self-center text-right normal-case tracking-wide">{labels[i].replace('_', ' ')}</span>
          {row.map((v, j) => (
            <div key={j} className="aspect-[1.3] min-h-[52px] grid place-items-center font-mono text-sm tabular-nums border border-ink/30 transition-transform hover:scale-105"
              style={{ background: i === j ? `rgb(var(--teal) / ${0.12 + 0.6 * (v / max)})` : `rgb(var(--signal) / ${v ? 0.15 + 0.7 * (v / max) : 0})` }}>{v}</div>))}
        </div>))}
      </div>
      <div className="eyebrow mt-2 normal-case tracking-wide">rows = true class · columns = predicted</div>
    </div>
  )
}

export function Importance({ items, label = 'mean |SHAP|', n = 10, nameKey = 'feature', valueKey = 'mean_abs_shap' }) {
  const top = items.slice(0, n), max = Math.max(...top.map((t) => Math.abs(t[valueKey])))
  return (
    <div className="space-y-2">
      {top.map((t, i) => (
        <div key={t[nameKey]} className="grid grid-cols-[minmax(0,10rem)_1fr_3.6rem] gap-3 items-center text-sm">
          <span className="truncate font-mono text-xs" title={t[nameKey]}>{t[nameKey]}</span>
          <div className="h-3 bg-ink/10"><div className={`h-full bar-grow ${t[valueKey] < 0 ? 'bg-teal' : 'bg-signal'}`} style={{ width: `${(Math.abs(t[valueKey]) / max) * 100}%`, '--d': `${i * 60}ms` }} /></div>
          <span className="font-mono text-xs text-right tabular-nums">{t[valueKey].toFixed(3)}</span>
        </div>))}
      <div className="eyebrow pt-1 normal-case tracking-wide">{label}</div>
    </div>
  )
}
