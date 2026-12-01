import { contours } from 'd3-contour'

/* The Atlas map is computed once at training time (backend ml/atlas.py) and fetched as compact arrays.
   Here we turn it into drawable geometry: density contours ("relief"), a hover index, and per-kind dot lists. */

let pending = null
export function loadAtlas() {
  if (!pending) {
    pending = fetch('/api/atlas')
      .then(async (r) => {
        if (!r.ok) throw new Error(r.status === 503 ? 'The atlas has not been built yet - run the training script.' : `Atlas unavailable (${r.status})`)
        return prepare(await r.json())
      })
      .catch((e) => { pending = null; throw e })
  }
  return pending
}

const CELL = 4 // world units per density cell

function boxBlur(src, w, h, r) {
  const tmp = new Float32Array(src.length)
  const out = new Float32Array(src.length)
  const span = 2 * r + 1
  for (let y = 0; y < h; y++) {
    let acc = 0
    const row = y * w
    for (let x = -r; x <= r; x++) acc += src[row + Math.min(w - 1, Math.max(0, x))]
    for (let x = 0; x < w; x++) {
      tmp[row + x] = acc / span
      acc += src[row + Math.min(w - 1, x + r + 1)] - src[row + Math.max(0, x - r)]
    }
  }
  for (let x = 0; x < w; x++) {
    let acc = 0
    for (let y = -r; y <= r; y++) acc += tmp[Math.min(h - 1, Math.max(0, y)) * w + x]
    for (let y = 0; y < h; y++) {
      out[y * w + x] = acc / span
      acc += tmp[Math.min(h - 1, y + r + 1) * w + x] - tmp[Math.max(0, y - r) * w + x]
    }
  }
  return out
}

function densityGrid(xs, ys, idx, gw, gh) {
  let g = new Float32Array(gw * gh)
  for (const i of idx) {
    const cx = Math.min(gw - 1, Math.max(0, Math.floor(xs[i] / CELL)))
    const cy = Math.min(gh - 1, Math.max(0, Math.floor(ys[i] / CELL)))
    g[cy * gw + cx] += 1
  }
  for (let p = 0; p < 3; p++) g = boxBlur(g, gw, gh, 2) // ~gaussian, sigma about 2.4 cells
  return g
}

/** Contour rings (in world units) for one group of points: [{level, value, path: Path2D}] - level 0 is the coastline. */
function relief(xs, ys, idx, gw, gh) {
  const g = densityGrid(xs, ys, idx, gw, gh)
  const mean = idx.length / (gw * gh)
  const levels = [0.55, 1.1, 2.2, 4.4, 8.8, 17.6, 35].map((m) => m * mean)
  return contours().size([gw, gh]).thresholds(levels)(g).map((c, level) => {
    const path = new Path2D()
    for (const poly of c.coordinates) {
      for (const ring of poly) {
        ring.forEach(([x, y], j) => (j ? path.lineTo(x * CELL, y * CELL) : path.moveTo(x * CELL, y * CELL)))
        path.closePath()
      }
    }
    return { level, value: c.value, path, empty: c.coordinates.length === 0 }
  })
}

function prepare(d) {
  const n = d.n
  const [W, H] = d.world
  const xs = Float32Array.from(d.x), ys = Float32Array.from(d.y)
  const ks = Uint8Array.from(d.k), ts = Uint8Array.from(d.t)
  // dots grouped by kind, in a fixed shuffled order so the "survey" can stipple them in gradually
  const order = Array.from({ length: n }, (_, i) => i)
  let seed = 7
  for (let i = n - 1; i > 0; i--) { seed = (seed * 16807) % 2147483647; const j = seed % (i + 1); [order[i], order[j]] = [order[j], order[i]] }
  const byKind = [[], [], []]
  for (const i of order) byKind[ks[i]].push(i)
  // relief: reported scams + spam form one landmass, everyday chat another
  const gw = Math.ceil(W / CELL), gh = Math.ceil(H / CELL)
  const scamIdx = [], dayIdx = []
  for (let i = 0; i < n; i++) (ks[i] === 2 ? dayIdx : scamIdx).push(i)
  const reliefScam = relief(xs, ys, scamIdx, gw, gh)
  const reliefDay = relief(xs, ys, dayIdx, gw, gh)
  // hover index: uniform grid buckets (counting sort)
  const HC = 12, cols = Math.ceil(W / HC), rows = Math.ceil(H / HC)
  const count = new Uint32Array(cols * rows + 1)
  const cellOf = (i) => Math.min(rows - 1, Math.floor(ys[i] / HC)) * cols + Math.min(cols - 1, Math.floor(xs[i] / HC))
  for (let i = 0; i < n; i++) count[cellOf(i) + 1]++
  for (let c = 1; c < count.length; c++) count[c] += count[c - 1]
  const fill = count.slice(0, -1), items = new Uint32Array(n)
  for (let i = 0; i < n; i++) items[fill[cellOf(i)]++] = i
  const territories = d.territories.map((t) => ({ ...t, rank: 0 }))
  territories.slice().sort((a, b) => b.size - a.size).forEach((t, r) => { t.rank = r })
  return { ...d, W, H, xs, ys, ks, ts, byKind, reliefScam, reliefDay, territories, hover: { HC, cols, rows, start: count, items } }
}

/** Nearest dot to a world position within `radius` world units (or -1). */
export function nearestPoint(a, wx, wy, radius) {
  const { HC, cols, rows, start, items } = a.hover
  const c0 = Math.max(0, Math.floor((wx - radius) / HC)), c1 = Math.min(cols - 1, Math.floor((wx + radius) / HC))
  const r0 = Math.max(0, Math.floor((wy - radius) / HC)), r1 = Math.min(rows - 1, Math.floor((wy + radius) / HC))
  let best = -1, bd = radius * radius
  for (let r = r0; r <= r1; r++) {
    for (let c = c0; c <= c1; c++) {
      const cell = r * cols + c
      for (let j = start[cell]; j < start[cell + 1]; j++) {
        const i = items[j]
        const dx = a.xs[i] - wx, dy = a.ys[i] - wy, dd = dx * dx + dy * dy
        if (dd < bd) { bd = dd; best = i }
      }
    }
  }
  return best
}

const pointCache = new Map()
export function loadPoint(i) {
  if (!pointCache.has(i)) {
    pointCache.set(i, fetch(`/api/atlas/point/${i}`).then((r) => (r.ok ? r.json() : null)).catch(() => null))
  }
  return pointCache.get(i)
}

/** Anonymisation placeholders in the public corpora (e.g. <URL>) rendered as readable tags. */
const PLACEHOLDER = { URL: 'link', NAMED_ENTITY: 'name', PHONE_NUMBER: 'phone no.', DATE_TIME: 'date', EMAIL_ADDRESS: 'e-mail',
  LOCATION: 'place', NRP: 'group', PERSON: 'name', IP_ADDRESS: 'ip address' }
export function splitPlaceholders(text) {
  return String(text || '').split(/(<[A-Z_]+>|\[[A-Z]{2,}\])/g).filter(Boolean).map((part) => {
    const m = part.match(/^<([A-Z_]+)>$|^\[([A-Z]{2,})\]$/)
    if (!m) return { text: part }
    const key = m[1] || m[2]
    return { tag: PLACEHOLDER[key] || key.toLowerCase().replace(/_/g, ' ') }
  })
}

export const KIND_LABEL = { scam: 'reported scam', spam: 'spam', everyday: 'everyday message' }
