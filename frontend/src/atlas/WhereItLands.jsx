import { useEffect, useState } from 'react'
import { ArrowRight } from 'lucide-react'
import AtlasMap, { Placeholdered } from './AtlasMap'
import { KIND_LABEL, loadAtlas } from './atlasData'
import { useInView } from '../components/ui'

/** Case-report section: a small Atlas with the message pinned among its closest real precedents. */
export default function WhereItLands({ loc, text }) {
  const [atlas, setAtlas] = useState(null)
  const [ref, seen] = useInView(0.25)
  useEffect(() => { loadAtlas().then(setAtlas).catch(() => setAtlas(false)) }, [])
  if (!loc || atlas === false) return null
  const terr = loc.territory
  const open = () => { try { sessionStorage.setItem('ss-survey', text) } catch { /* ignore */ } window.location.hash = 'atlas' }
  return (
    <div ref={ref} className="grid md:grid-cols-[minmax(0,290px)_minmax(0,1fr)] gap-8 items-start">
      <div className="relative w-full max-w-[340px] border border-ink/30 bg-paper2/50 shadow-[var(--shadow-paper)]" style={{ aspectRatio: '1000 / 926' }}>
        {atlas ? <AtlasMap atlas={atlas} pin={seen ? { ...loc, key: 'report' } : null} mini />
          : <p className="absolute inset-0 grid place-items-center font-hand text-xl text-muted">unrolling the map…</p>}
      </div>
      <div className="min-w-0">
        {terr && !loc.uncharted ? (
          <p className="leading-none"><span className="text-[15px] text-ink2 mr-2">Lands in</span><span className="font-hand text-[2.2rem] text-signal">{terr.name}</span></p>
        ) : <p className="font-hand text-[2.2rem] leading-none text-ink2">Terra incognita</p>}
        <p className="mt-2 text-[13px] text-ink2 leading-relaxed max-w-prose">
          {terr && !loc.uncharted
            ? `${terr.size.toLocaleString('en-IN')} real messages live here, ${Math.round(terr.scam_share * 100)}% of them reported scams. These are the closest ones on file:`
            : 'Nothing in the public corpora reads much like this message, so the map has little to add here.'}
        </p>
        <ol className="mt-3 space-y-2.5">
          {loc.precedents.map((p, i) => (
            <li key={p.id} className="grid grid-cols-[1.25rem_1fr] gap-2">
              <span className="typed text-[11px] text-signal pt-0.5">{i + 1}</span>
              <div className="min-w-0">
                <p className="typed text-[10px] uppercase tracking-[0.12em]"><span className="text-ink tabular-nums">{Math.round(p.similarity * 100)}% alike</span> · <span className={p.kind === 'everyday' ? 'text-teal' : p.kind === 'spam' ? 'text-ochre' : 'text-signal'}>{KIND_LABEL[p.kind]}</span></p>
                <p className="text-[13px] leading-snug text-ink2 line-clamp-2 break-words mt-0.5"><Placeholdered text={p.text} /></p>
              </div>
            </li>
          ))}
        </ol>
        {text && <button type="button" onClick={open} className="chip mt-5">Open on the Atlas <ArrowRight size={12} /></button>}
        <p className="mt-4 typed text-[10px] text-muted leading-relaxed max-w-prose">Resemblance only: the pin's position does not change the score above.</p>
      </div>
    </div>
  )
}
