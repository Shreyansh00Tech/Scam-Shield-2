import { Eyebrow } from './ui'

/** Diverging SHAP bars. Values are the exact SHAP numbers returned by the API - nothing is rescaled
 *  except for bar *length* (relative to the largest |SHAP| in this panel). */
export default function ShapBars({ explanation, title = 'Why this score - real SHAP values' }) {
  if (!explanation) return null
  const items = explanation.contributions || []
  const max = Math.max(...items.map((i) => Math.abs(i.shap)), 1e-9)
  const nameOf = (i) => i.term || i.label || i.feature
  const posWord = explanation.explained_class ? `toward ${explanation.explained_class}` : 'toward scam'
  return (
    <div>
      <div className="flex flex-wrap items-baseline justify-between gap-2 mb-4">
        <Eyebrow>{title}</Eyebrow>
        <span className="font-mono text-[11px] text-muted">{explanation.method} · {explanation.explained_model}{explanation.explained_class ? ` · class "${explanation.explained_class}"` : ''}</span>
      </div>
      <div className="grid grid-cols-[1fr_auto] md:grid-cols-[minmax(0,1.2fr)_minmax(0,1.6fr)_auto] gap-x-4 gap-y-2.5 items-center">
        {items.map((it, i) => {
          const pos = it.shap > 0
          const w = (Math.abs(it.shap) / max) * 50
          return (
            <div key={nameOf(it) + i} className="contents">
              <div className="text-sm leading-tight truncate" title={nameOf(it)}>
                <span className={it.aggregate ? 'italic text-ink2' : 'font-medium'}>{nameOf(it)}</span>
                {it.value !== undefined && it.value !== null && <span className="font-mono text-[11px] text-muted ml-2">= {typeof it.value === 'number' ? +it.value.toFixed(2) : String(it.value)}</span>}
              </div>
              <div className="hidden md:block relative h-5">
                <div className="absolute left-1/2 top-0 bottom-0 w-px bg-ink/60" />
                <div className={`absolute top-[3px] bottom-[3px] bar-grow ${pos ? 'bg-signal' : 'bg-teal'}`}
                  style={{ [pos ? 'left' : 'right']: '50%', width: `${w}%`, '--o': pos ? 'left' : 'right', '--d': `${i * 70}ms` }} />
              </div>
              <div className={`font-mono text-xs tabular-nums text-right ${pos ? 'text-signal' : 'text-teal'}`}>{pos ? '+' : ''}{it.shap.toFixed(3)}</div>
            </div>
          )
        })}
      </div>
      <div className="mt-4 flex flex-wrap gap-x-6 gap-y-1 eyebrow normal-case tracking-wider">
        <span><i className="inline-block w-3 h-2 bg-signal mr-2" />pushes {posWord}</span>
        <span><i className="inline-block w-3 h-2 bg-teal mr-2" />pushes the other way</span>
        {explanation.base_value !== undefined && <span>base value {explanation.base_value.toFixed(3)} ({explanation.output_space})</span>}
      </div>
      {explanation.note && <p className="mt-3 text-sm text-ink2 max-w-2xl">{explanation.note}</p>}
    </div>
  )
}
