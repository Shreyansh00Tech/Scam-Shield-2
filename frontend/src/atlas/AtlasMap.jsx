import { forwardRef, useCallback, useEffect, useImperativeHandle, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { select } from 'd3-selection'
import { zoom as d3zoom, zoomIdentity } from 'd3-zoom'
import 'd3-transition'
import { easeCubicInOut } from 'd3-ease'
import { LocateFixed, Minus, Plus } from 'lucide-react'
import { KIND_LABEL, loadPoint, nearestPoint, splitPlaceholders } from './atlasData'
import { prefersReducedMotion } from '../components/ui'

/* ------------------------------------------------------------------ theme -- */
const VARS = ['paper', 'paper2', 'ink', 'ink2', 'muted', 'signal', 'teal', 'ochre']
function readTheme() {
  const cs = getComputedStyle(document.documentElement)
  const o = { night: document.documentElement.classList.contains('night') }
  for (const v of VARS) o[v] = cs.getPropertyValue(`--${v}`).trim()
  return o
}
function useTheme() {
  const [theme, setTheme] = useState(readTheme)
  useEffect(() => {
    const mo = new MutationObserver(() => setTheme(readTheme()))
    mo.observe(document.documentElement, { attributes: true, attributeFilter: ['class'] })
    return () => mo.disconnect()
  }, [])
  return theme
}
const rgba = (v, a) => `rgb(${v} / ${a})`

/** Text with the corpora's anonymisation placeholders shown as small tags. */
export function Placeholdered({ text }) {
  return splitPlaceholders(text).map((p, i) => (p.tag ? <span key={i} className="ph">{p.tag}</span> : <span key={i}>{p.text}</span>))
}

/* -------------------------------------------------------------- drawing -- */
function niceStep(raw) {
  const p = Math.pow(10, Math.floor(Math.log10(raw)))
  const m = raw / p
  return (m < 1.5 ? 1 : m < 3.5 ? 2 : m < 7.5 ? 5 : 10) * p
}

function drawMap(ctx, a, th, fit, t, w, h, dpr, reveal, mini, focusTerritory) {
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
  ctx.clearRect(0, 0, w, h)
  ctx.save()
  const inset = mini ? 0 : 13
  ctx.beginPath(); ctx.rect(inset, inset, w - 2 * inset, h - 2 * inset); ctx.clip()
  const k = t.k, sc = k * fit.s
  ctx.setTransform(dpr * sc, 0, 0, dpr * sc, dpr * (t.x + k * fit.ox), dpr * (t.y + k * fit.oy))
  const px = 1 / sc
  const fade = Math.min(1, reveal / 0.4)

  if (!mini) { // graticule
    const step = niceStep(120 / k)
    ctx.lineWidth = px
    ctx.strokeStyle = rgba(th.ink, th.night ? 0.07 : 0.055)
    ctx.beginPath()
    for (let x = -a.W; x <= 2 * a.W; x += step) { ctx.moveTo(x, -a.H); ctx.lineTo(x, 2 * a.H) }
    for (let y = -a.H; y <= 2 * a.H; y += step) { ctx.moveTo(-a.W, y); ctx.lineTo(2 * a.W, y) }
    ctx.stroke()
  }
  const groups = [[a.reliefDay, th.teal, th.night ? 0.13 : 0.09], [a.reliefScam, th.signal, th.night ? 0.1 : 0.065]]
  for (const [rel, col, al] of groups) {
    if (!rel[0] || rel[0].empty) continue
    ctx.fillStyle = rgba(col, al * fade)
    ctx.fill(rel[0].path, 'evenodd')
    for (let l = 2; l < rel.length; l += 2) { ctx.fillStyle = rgba(col, 0.04 * fade); ctx.fill(rel[l].path, 'evenodd') }
  }
  for (const [rel, col] of groups) { // coastline with a soft wash, then the contour lines
    if (!rel[0] || rel[0].empty) continue
    ctx.strokeStyle = rgba(col, 0.09 * fade); ctx.lineWidth = 7 * px; ctx.stroke(rel[0].path)
    ctx.strokeStyle = rgba(th.ink2, (th.night ? 0.5 : 0.55) * fade); ctx.lineWidth = 1.15 * px; ctx.stroke(rel[0].path)
    for (let l = 1; l < rel.length; l++) {
      const index = l % 2 === 0
      if (mini && !index) continue
      ctx.strokeStyle = rgba(col, (index ? 0.45 : 0.26) * fade)
      ctx.lineWidth = (index ? 1 : 0.6) * px
      ctx.stroke(rel[l].path)
    }
  }
  // stippled dots: every real message, gradually inked in on first view
  const dr = Math.min(1, Math.max(0, (reveal - 0.12) / 0.88))
  const half = (mini ? 0.8 : 1.05) * Math.pow(k, 0.38) * px
  const colors = [rgba(th.signal, th.night ? 0.78 : 0.64), rgba(th.ochre, 0.9), rgba(th.teal, th.night ? 0.82 : 0.74)]
  const dim = focusTerritory != null
  const round = k > 1.5
  // world-space view bounds, so zoomed-in frames only touch visible dots
  const vx0 = (inset - (t.x + k * fit.ox)) / sc - 4, vy0 = (inset - (t.y + k * fit.oy)) / sc - 4
  const vx1 = vx0 + (w - 2 * inset) / sc + 8, vy1 = vy0 + (h - 2 * inset) / sc + 8
  const dot = (i, grow) => {
    const x = a.xs[i], y = a.ys[i]
    if (x < vx0 || x > vx1 || y < vy0 || y > vy1) return
    const r = half * grow
    if (round) { ctx.moveTo(x + r, y); ctx.arc(x, y, r, 0, 6.2832) } else ctx.rect(x - r, y - r, 2 * r, 2 * r)
  }
  for (const kind of [2, 0, 1]) {
    const list = a.byKind[kind]
    const m = Math.floor(list.length * dr)
    ctx.fillStyle = colors[kind]
    if (!dim) {
      ctx.beginPath()
      for (let j = 0; j < m; j++) dot(list[j], 1)
      ctx.fill()
      continue
    }
    ctx.globalAlpha = 0.32
    ctx.beginPath()
    for (let j = 0; j < m; j++) if (a.ts[list[j]] !== focusTerritory) dot(list[j], 1)
    ctx.fill()
    ctx.globalAlpha = 1
    ctx.beginPath()
    for (let j = 0; j < m; j++) if (a.ts[list[j]] === focusTerritory) dot(list[j], 1.15)
    ctx.fill()
  }
  ctx.restore()
}

/* ---------------------------------------------------------------- chrome -- */
function Neatline({ w, h }) {
  const seg = 34, o = 6, band = 6
  const bars = []
  for (let x = o, i = 0; x < w - o; x += seg, i++) if (i % 2 === 0) bars.push([x, o, Math.min(seg, w - o - x), band], [x, h - o - band, Math.min(seg, w - o - x), band])
  for (let y = o + band, i = 0; y < h - o - band; y += seg, i++) if (i % 2 === 0) bars.push([o, y, band, Math.min(seg, h - o - band - y)], [w - o - band, y, band, Math.min(seg, h - o - band - y)])
  return (
    <svg className="absolute inset-0 pointer-events-none" width={w} height={h} aria-hidden>
      <rect x={o} y={o} width={w - 2 * o} height={h - 2 * o} fill="none" stroke="rgb(var(--paper))" strokeWidth={band * 2} />
      {bars.map(([x, y, bw, bh], i) => <rect key={i} x={x} y={y} width={bw} height={bh} fill="rgb(var(--ink) / .72)" />)}
      <rect x={o} y={o} width={w - 2 * o} height={h - 2 * o} fill="none" stroke="rgb(var(--ink) / .75)" strokeWidth="1" />
      <rect x={o + band} y={o + band} width={w - 2 * (o + band)} height={h - 2 * (o + band)} fill="none" stroke="rgb(var(--ink) / .75)" strokeWidth="1" />
    </svg>
  )
}

function Compass({ size = 84 }) {
  const ray = (deg, r, wide) => {
    const a = (deg - 90) * Math.PI / 180, l = (deg - 90 - 45) * Math.PI / 180, rr = (deg - 90 + 45) * Math.PI / 180
    const tip = [r * Math.cos(a), r * Math.sin(a)], L = [wide * Math.cos(l), wide * Math.sin(l)], R = [wide * Math.cos(rr), wide * Math.sin(rr)]
    return (
      <g key={deg}>
        <polygon points={`0,0 ${tip} ${L}`} fill="rgb(var(--ink) / .82)" />
        <polygon points={`0,0 ${tip} ${R}`} fill="rgb(var(--paper))" stroke="rgb(var(--ink) / .82)" strokeWidth=".9" />
      </g>
    )
  }
  return (
    <svg width={size} height={size} viewBox="-56 -60 112 116" className="pointer-events-none" aria-hidden>
      <circle r="38" fill="none" stroke="rgb(var(--ink) / .55)" strokeWidth=".9" />
      <circle r="33" fill="none" stroke="rgb(var(--ink) / .35)" strokeWidth=".7" strokeDasharray="1.5 3" />
      {[45, 135, 225, 315].map((d) => ray(d, 27, 5))}
      {[0, 90, 180, 270].map((d) => ray(d, 46, 7))}
      <circle r="2.6" fill="rgb(var(--signal))" />
      <text y="-49" textAnchor="middle" className="display" fontSize="14" fill="rgb(var(--signal))">N</text>
    </svg>
  )
}

function PushPin() {
  return (
    <svg width="30" height="44" viewBox="0 0 30 44" aria-hidden>
      <line x1="15" y1="20" x2="15" y2="43" stroke="rgb(var(--ink) / .75)" strokeWidth="1.6" strokeLinecap="round" />
      <ellipse cx="15" cy="20" rx="7.5" ry="2.6" fill="rgb(var(--signal))" />
      <path d="M10 8 h10 l-1.6 10 h-6.8 z" fill="rgb(var(--signal))" />
      <ellipse cx="15" cy="8" rx="9.5" ry="6.2" fill="rgb(var(--signal))" />
      <ellipse cx="12" cy="6.2" rx="3.4" ry="1.8" fill="rgb(var(--paper) / .55)" />
    </svg>
  )
}

/* ---------------------------------------------------------------- the map -- */
const CORNER = { tl: 'left-7 top-7', bl: 'left-7 bottom-7', tr: 'right-7 top-7', br: 'right-7 bottom-7' }

const AtlasMap = forwardRef(function AtlasMap({ atlas: a, pin, activePrecedent = null, mini = false, focusTerritory = null, overlays = [], className = '', style }, ref) {
  const wrap = useRef(null)
  const canvas = useRef(null)
  const zoomer = useRef(null)
  const hintTimer = useRef(0)
  const [size, setSize] = useState({ w: 0, h: 0 })
  const [t, setT] = useState(zoomIdentity)
  const theme = useTheme()
  const reduced = prefersReducedMotion()
  const [reveal, setReveal] = useState(mini || reduced ? 1 : 0)
  const [hover, setHover] = useState(-1)
  const [sticky, setSticky] = useState(-1)
  const [tip, setTip] = useState(null)
  const [hint, setHint] = useState(false)
  const [phase, setPhase] = useState('idle')
  const overlayEls = useRef({})
  const [reserved, setReserved] = useState([])

  useLayoutEffect(() => {
    const el = wrap.current
    const ro = new ResizeObserver(([e]) => setSize({ w: Math.round(e.contentRect.width), h: Math.round(e.contentRect.height) }))
    ro.observe(el)
    return () => ro.disconnect()
  }, [])
  const { w, h } = size
  useLayoutEffect(() => {
    if (!wrap.current || !w) return
    const base = wrap.current.getBoundingClientRect()
    const boxes = Object.values(overlayEls.current).filter(Boolean).map((el) => {
      const r = el.getBoundingClientRect()
      return [r.left - base.left - 8, r.top - base.top - 8, r.right - base.left + 8, r.bottom - base.top + 8, el.dataset.fade === '1']
    })
    if (!mini) boxes.push([w - 70, 14, w, 170, false], [w - 112, h - 112, w, h, false])
    setReserved(boxes)
  }, [w, h, mini, overlays.length])
  const fit = useMemo(() => {
    if (!a || !w || !h) return null
    const pad = mini ? 6 : 34
    const s = Math.min((w - 2 * pad) / a.W, (h - 2 * pad) / a.H)
    return { s, ox: (w - a.W * s) / 2, oy: (h - a.H * s) / 2 }
  }, [a, w, h, mini])
  const toScreen = useCallback((wx, wy) => [t.x + t.k * (fit.ox + wx * fit.s), t.y + t.k * (fit.oy + wy * fit.s)], [t, fit])

  // first view: contours wash in, then 18k dots are stippled in
  useEffect(() => {
    if (!a || !w || reveal >= 1) return undefined
    let raf, start
    const tick = (now) => {
      start ??= now
      const p = Math.min(1, (now - start) / 1900)
      setReveal(1 - Math.pow(1 - p, 3))
      if (p < 1) raf = requestAnimationFrame(tick)
    }
    raf = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(raf)
  }, [a, w]) // eslint-disable-line react-hooks/exhaustive-deps

  const pinTerritory = pin?.territory?.id ?? null
  const dimTo = focusTerritory ?? (mini ? pinTerritory : null)
  useEffect(() => {
    if (!a || !fit) return
    const c = canvas.current
    const dpr = Math.min(2, window.devicePixelRatio || 1)
    if (c.width !== Math.round(w * dpr) || c.height !== Math.round(h * dpr)) { c.width = Math.round(w * dpr); c.height = Math.round(h * dpr) }
    drawMap(c.getContext('2d'), a, theme, fit, t, w, h, dpr, reveal, mini, dimTo)
  }, [a, fit, t, theme, reveal, w, h, mini, dimTo])

  // pan & zoom (not on the mini map). Plain wheel scrolls the page; Ctrl/Cmd + wheel or a pinch zooms.
  useEffect(() => {
    if (mini || !w || !h) return undefined
    const el = wrap.current
    const z = d3zoom().scaleExtent([1, 12]).extent([[0, 0], [w, h]]).translateExtent([[0, 0], [w, h]])
      .filter((e) => {
        if (e.type === 'wheel') {
          if (e.ctrlKey || e.metaKey) return true
          setHint(true); clearTimeout(hintTimer.current); hintTimer.current = setTimeout(() => setHint(false), 1400)
          return false
        }
        if (e.type === 'touchstart') return e.touches.length > 1
        if (e.type === 'dblclick') return false
        return !e.ctrlKey && !e.button
      })
      .on('zoom', (e) => setT(e.transform))
    zoomer.current = z
    const sel = select(el)
    sel.call(z).call(z.transform, zoomIdentity)
    return () => { sel.interrupt(); sel.on('.zoom', null); clearTimeout(hintTimer.current) }
  }, [mini, w, h])

  const flyTo = useCallback((wx, wy, k = 2.2, dur = 950) => new Promise((done) => {
    const z = zoomer.current
    if (!z || !fit) { done(); return }
    const bx = fit.ox + wx * fit.s, by = fit.oy + wy * fit.s
    const tx = Math.min(0, Math.max(w - k * w, w / 2 - k * bx))
    const ty = Math.min(0, Math.max(h - k * h, h / 2 - k * by))
    const target = zoomIdentity.translate(tx, ty).scale(k)
    const sel = select(wrap.current)
    if (reduced) { sel.call(z.transform, target); done(); return }
    sel.transition().duration(dur).ease(easeCubicInOut).call(z.transform, target).on('end', done).on('interrupt', done)
  }), [fit, w, h, reduced])
  const resetView = useCallback(() => {
    const z = zoomer.current
    if (!z) return
    const sel = select(wrap.current)
    if (reduced) sel.call(z.transform, zoomIdentity)
    else sel.transition().duration(700).ease(easeCubicInOut).call(z.transform, zoomIdentity)
  }, [reduced])
  const zoomBy = (f) => { const z = zoomer.current; if (z) select(wrap.current).transition().duration(reduced ? 0 : 350).call(z.scaleBy, f) }
  useImperativeHandle(ref, () => ({ flyTo, resetView }), [flyTo, resetView])

  // a new pin: fly there, drop it, then run the strings out to its precedents
  const pinKey = pin ? `${pin.key ?? ''}|${pin.x}|${pin.y}` : null
  useEffect(() => {
    if (!pin || !fit) { setPhase('idle'); return undefined }
    let alive = true
    const timers = []
    const after = (ms, fn) => timers.push(setTimeout(() => alive && fn(), ms))
    if (reduced) { setPhase('strings'); return undefined }
    if (mini) { setPhase('drop'); after(620, () => setPhase('strings')); return () => { alive = false; timers.forEach(clearTimeout) } }
    setPhase('fly')
    flyTo(pin.x, pin.y, pin.uncharted ? 1.5 : 2.3).then(() => {
      if (!alive) return
      setPhase('drop')
      after(620, () => setPhase('strings'))
    })
    return () => { alive = false; timers.forEach(clearTimeout) }
  }, [pinKey, !!fit]) // eslint-disable-line react-hooks/exhaustive-deps

  // hover / tap a dot to read the real message behind it
  const shown = sticky >= 0 ? sticky : hover
  useEffect(() => {
    if (shown < 0) { setTip(null); return undefined }
    let live = true
    setTip({ i: shown, loading: true })
    const timer = setTimeout(() => loadPoint(shown).then((p) => live && setTip(p ? { i: shown, ...p } : null)), 90)
    return () => { live = false; clearTimeout(timer) }
  }, [shown])
  const pickAt = (e) => {
    if (!fit || !a) return -1
    const r = wrap.current.getBoundingClientRect()
    const sx = e.clientX - r.left, sy = e.clientY - r.top
    const wx = ((sx - t.x) / t.k - fit.ox) / fit.s, wy = ((sy - t.y) / t.k - fit.oy) / fit.s
    return nearestPoint(a, wx, wy, (e.pointerType === 'touch' ? 14 : 7) / (t.k * fit.s))
  }
  const onMove = (e) => { if (mini || e.pointerType !== 'mouse' || e.buttons) return; setHover(pickAt(e)) }
  const onClick = (e) => { if (mini) return; const i = pickAt(e); setSticky(i >= 0 && i !== sticky ? i : -1) }

  // territory labels, placed greedily from the largest down so none overlap
  const labels = useMemo(() => {
    if (!a || !fit) return []
    const placed = []
    return [...a.territories].sort((x, y) => x.rank - y.rank).map((tr) => {
      const [sx, sy] = toScreen(tr.x, tr.y)
      const fs = mini ? 13 : Math.round(Math.min(31, 17 + 10 * Math.sqrt(tr.size / 1400)) * (w < 640 ? 0.72 : 1))
      const bw = tr.name.length * fs * 0.43 + 10, bh = fs * 1.15 + (mini ? 0 : 13)
      const box = [sx - bw / 2, sy - bh / 2, sx + bw / 2, sy + bh / 2]
      const edge = mini ? 2 : 16
      const inside = box[0] > edge && box[2] < w - edge && box[1] > edge && box[3] < h - edge
      const hits = (b) => !(box[2] < b[0] || box[0] > b[2] || box[3] < b[1] || box[1] > b[3])
      const clash = placed.some(hits) || reserved.some((b) => !(b[4] && t.k > 1.15) && hits(b))
      const wanted = !mini
      const visible = wanted && inside && !clash
      if (visible) placed.push(box)
      return { ...tr, sx, sy, fs, visible, angle: (((tr.id * 37) % 11) - 5) * 0.7 }
    })
  }, [a, fit, toScreen, mini, w, h, pinTerritory, reserved, t.k])

  const pinXY = pin && fit ? toScreen(pin.x, pin.y) : null
  const precs = pin?.precedents || []
  const hoverXY = a && fit && shown >= 0 ? toScreen(a.xs[shown], a.ys[shown]) : null
  const tipPos = hoverXY ? { left: Math.min(Math.max(hoverXY[0] + 16, 16), w - 316), top: Math.min(Math.max(hoverXY[1] - 24, 16), h - 210) } : null

  return (
    <div ref={wrap} className={`atlas-map absolute inset-0 overflow-hidden select-none ${mini ? '' : 'cursor-grab active:cursor-grabbing'} ${hover >= 0 ? '!cursor-pointer' : ''} ${className}`}
      style={{ touchAction: mini ? 'auto' : 'pan-y', ...style }} onPointerMove={onMove} onPointerLeave={() => setHover(-1)} onClick={onClick}
      role="region" aria-roledescription="map" aria-label={a ? `Scam Atlas: ${a.n.toLocaleString('en-IN')} real messages in ${a.territories.length} territories` : 'Loading map'}>
      <canvas ref={canvas} className="absolute inset-0 w-full h-full" />

      {/* territory names */}
      {labels.map((l) => (
        <div key={l.id} className="absolute left-0 top-0 pointer-events-none transition-opacity duration-300"
          style={{ transform: `translate(${l.sx}px, ${l.sy}px)`, opacity: l.visible ? (dimTo != null && dimTo !== l.id ? 0.45 : 1) : 0 }}>
          <div style={{ transform: `translate(-50%, -50%) rotate(${l.angle}deg)` }} className="text-center whitespace-nowrap">
            <div className={reveal < 1 ? 'ink-in' : ''} style={{ '--d': `${0.9 + l.rank * 0.06}s` }}>
              <div className={`font-hand leading-none atlas-label ${l.id === pinTerritory ? 'text-signal' : 'text-ink2'}`} style={{ fontSize: l.fs }}>{l.name}</div>
              {!mini && <div className="typed uppercase text-[8.5px] tracking-[0.16em] text-muted mt-0.5 atlas-label">{l.size.toLocaleString('en-IN')} · {Math.round(l.scam_share * 100)}% scam</div>}
            </div>
          </div>
        </div>
      ))}

      {/* strings, precedent markers, hover ring */}
      {fit && (
        <svg className="absolute inset-0 pointer-events-none" width={w} height={h} aria-hidden>
          {phase === 'strings' && pinXY && precs.map((p, i) => {
            const [x2, y2] = toScreen(p.x, p.y)
            const x1 = pinXY[0], y1 = pinXY[1] - 31
            const sag = Math.min(46, Math.hypot(x2 - x1, y2 - y1) * 0.2)
            return <path key={`s${p.id}`} d={`M${x1} ${y1} Q${(x1 + x2) / 2} ${(y1 + y2) / 2 + sag} ${x2} ${y2}`} pathLength="1" fill="none"
              stroke="rgb(var(--signal))" strokeWidth={activePrecedent === p.id ? 2 : 1.25} strokeOpacity={activePrecedent == null || activePrecedent === p.id ? 0.9 : 0.35}
              strokeLinecap="round" className="draw" style={{ '--d': `${i * 0.11}s`, animationDuration: '.75s' }} />
          })}
          {phase === 'strings' && precs.map((p, i) => {
            const [x, y] = toScreen(p.x, p.y)
            const on = activePrecedent === p.id
            return (
              <g key={`m${p.id}`} transform={`translate(${x} ${y})`}>
                <g className="pop-in" style={{ '--d': `${0.45 + i * 0.11}s` }}>
                  <circle r={on ? 7 : 5} fill="rgb(var(--paper))" stroke="rgb(var(--signal))" strokeWidth={on ? 2.2 : 1.6} />
                  {!mini && <text x="9" y="-7" className="typed" fontSize="10" fill="rgb(var(--signal))">{i + 1}</text>}
                </g>
              </g>
            )
          })}
          {hoverXY && <circle cx={hoverXY[0]} cy={hoverXY[1]} r="6" fill="none" stroke="rgb(var(--ink))" strokeWidth="1.4" />}
        </svg>
      )}

      {/* the pin */}
      {pinXY && phase !== 'idle' && phase !== 'fly' && (
        <div key={pinKey} className="absolute left-0 top-0 pointer-events-none z-10" style={{ transform: `translate(${pinXY[0]}px, ${pinXY[1]}px)` }}>
          <span className="absolute -left-[13px] -top-[4px] w-[26px] h-[8px] rounded-[50%] bg-ink/30 blur-[1.5px] pin-shadow" />
          <span className="absolute -left-[9px] -top-[9px] w-[18px] h-[18px] rounded-full border-[1.5px] border-signal pin-ripple" />
          <div className="absolute -left-[15px] -top-[43px] pin-drop"><PushPin /></div>
          {!mini && phase === 'strings' && (pin.territory || pin.uncharted) && (
            <span className="absolute left-[14px] -top-[50px] font-hand text-[1.25rem] leading-none text-signal whitespace-nowrap atlas-label ink-in" style={{ '--d': '.15s' }}>
              {pin.uncharted ? 'terra incognita' : pin.territory.name}
            </span>
          )}
        </div>
      )}

      {/* specimen slip for the hovered dot */}
      {tip && tipPos && !mini && (
        <div className="absolute z-20 w-[300px] bg-paper border border-ink/45 p-4 shadow-[var(--shadow-lift)] fade-in pointer-events-none" style={tipPos}>
          {tip.loading ? <div className="typed text-[11px] text-muted">reading the specimen…</div> : (
            <>
              <div className="flex items-center justify-between gap-3 typed text-[10px] uppercase tracking-[0.14em]">
                <span className={tip.kind === 'everyday' ? 'text-teal' : tip.kind === 'spam' ? 'text-ochre' : 'text-signal'}>{KIND_LABEL[tip.kind]}</span>
                <span className="text-muted truncate">{tip.source}</span>
              </div>
              <p className="mt-2.5 text-[13.5px] leading-snug text-ink line-clamp-6 break-words"><Placeholdered text={tip.text} /></p>
              <p className="mt-2.5 font-hand text-[1.2rem] leading-none text-ink2">{tip.territory}{tip.category ? <span className="typed text-[10px] text-muted ml-2">{tip.category}</span> : null}</p>
            </>
          )}
        </div>
      )}

      {!mini && w > 0 && <Neatline w={w} h={h} />}

      {!mini && overlays.map((o) => {
        const hide = o.fade && t.k > 1.15
        return (
          <div key={o.id} ref={(el) => { overlayEls.current[o.id] = el }} data-fade={o.fade ? '1' : '0'} onClick={(e) => e.stopPropagation()}
            className={`absolute z-10 transition-opacity duration-500 ${CORNER[o.corner]} ${o.className || ''}`} style={{ opacity: hide ? 0 : 1, pointerEvents: hide ? 'none' : undefined }}>
            {o.node}
          </div>
        )
      })}

      {!mini && (
        <>
          <div className="absolute right-6 top-6 flex flex-col gap-1.5 z-10" onClick={(e) => e.stopPropagation()}>
            {[[Plus, 'Zoom in', () => zoomBy(1.6)], [Minus, 'Zoom out', () => zoomBy(1 / 1.6)], [LocateFixed, 'Show the whole map', resetView]].map(([I, label, fn]) => (
              <button key={label} type="button" onClick={fn} aria-label={label} title={label}
                className="w-9 h-9 grid place-items-center rounded-full border border-ink/60 bg-paper/90 hover:bg-ink hover:text-paper transition-colors">
                <I size={15} />
              </button>
            ))}
          </div>
          <div className="absolute right-5 bottom-5 hidden sm:block opacity-90"><Compass size={w < 900 ? 66 : 84} /></div>
          <div className={`absolute left-1/2 bottom-7 -translate-x-1/2 z-20 typed text-[11px] tracking-[0.12em] uppercase bg-ink text-paper px-3.5 py-2 pointer-events-none transition-opacity duration-300 ${hint ? 'opacity-95' : 'opacity-0'}`}>
            Hold Ctrl / ⌘ and scroll — or pinch — to zoom
          </div>
        </>
      )}
    </div>
  )
})

export default AtlasMap
