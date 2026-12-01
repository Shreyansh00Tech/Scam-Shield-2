/* In-browser OCR with a self-hosted Tesseract (public/ocr). The image never leaves the browser. */

let workerPromise = null
let workerKey = ''
let listener = null

const abs = (p) => new URL(p, window.location.origin).href

export function ocrReady() { return workerPromise !== null }

async function getWorker(langs) {
  const key = langs.join('+')
  if (workerPromise && workerKey === key) return workerPromise
  if (workerPromise) { try { (await workerPromise).terminate() } catch { /* already gone */ } }
  workerKey = key
  workerPromise = (async () => {
    const { createWorker } = await import('tesseract.js')
    return createWorker(langs, 1, {
      workerPath: abs('/ocr/worker.min.js'),
      corePath: abs('/ocr/core'),
      langPath: abs('/ocr/lang'),
      gzip: true,
      logger: (m) => listener?.(m),
    })
  })().catch((e) => { workerPromise = null; throw e })
  return workerPromise
}

export function loadImage(url) {
  return new Promise((resolve, reject) => {
    const img = new Image()
    img.onload = () => resolve(img)
    img.onerror = () => reject(new Error('This file could not be opened as an image.'))
    img.src = url
  })
}

/** Grey-scale, invert dark-mode screenshots, and upscale small ones: Tesseract reads dark text on light best. */
function prepare(img) {
  const w0 = img.naturalWidth, h0 = img.naturalHeight
  let scale = w0 < 1000 ? Math.min(2.2, 1500 / w0) : 1
  if (Math.max(w0, h0) * scale > 3000) scale = 3000 / Math.max(w0, h0)
  const w = Math.round(w0 * scale), h = Math.round(h0 * scale)
  const c = document.createElement('canvas')
  c.width = w; c.height = h
  const ctx = c.getContext('2d', { willReadFrequently: true })
  ctx.imageSmoothingQuality = 'high'
  ctx.drawImage(img, 0, 0, w, h)
  const d = ctx.getImageData(0, 0, w, h)
  const px = d.data
  let sum = 0
  for (let i = 0; i < px.length; i += 4) {
    const g = 0.299 * px[i] + 0.587 * px[i + 1] + 0.114 * px[i + 2]
    px[i] = px[i + 1] = px[i + 2] = g
    sum += g
  }
  const dark = sum / (px.length / 4) < 115
  if (dark) for (let i = 0; i < px.length; i += 4) { px[i] = px[i + 1] = px[i + 2] = 255 - px[i] }
  ctx.putImageData(d, 0, 0)
  return { canvas: c, scale, dark }
}

const JUNK = [
  /^\d{1,2}[:.]\d{2}\s*(am|pm)?\s*[✓✔√vV/\\]*$/i, // timestamps
  /^(today|yesterday|now|delivered|read|seen|sent|online|typing\W*|type a message|text message|imessage|sms|rcs message|message|messages|chat)$/i,
  /^(tap to load|end-to-end encrypted|messages and calls are end-to-end encrypted).*$/i,
  /^(?=.*(%|\blte\b|\b[345]g\b|wi-?fi))[\d\sa-z:%.,|/\\()\-+°]{0,24}$/i, // status-bar remnants (battery %, network)
]
const TLDS = 'com|in|top|xyz|info|online|site|live|co|net|org|link|ly|me|app|io|club|shop|store|vip|icu|cc|tk|ml|ga|cf|gq|cn|ru|biz|page|support|services'

const keep = (l) => (l.match(/[A-Za-z\u0900-\u097F0-9]/g) || []).length >= 2 && !JUNK.some((r) => r.test(l))

/** Lines (with '' between paragraphs) -> a clean transcript: chat chrome dropped, wrapped lines re-joined, split links repaired. */
export function tidyText(lines) {
  const paras = []
  let cur = []
  for (const raw of lines) {
    const l = String(raw).replace(/\s+/g, ' ').trim()
    if (!l) { if (cur.length) { paras.push(cur); cur = [] } continue }
    if (keep(l)) cur.push(l)
  }
  if (cur.length) paras.push(cur)
  // stray glyphs at the start of a bubble (avatar letters, read ticks): "2", "C1", "R"
  const stray = /^(?:\d|[A-Z]\d|\d[A-Z]|[B-HJ-Z])\s+(?=\S)/
  let t = paras.map((p) => p.join(' ').replace(/^[^\w"'(₹$£€+\u0900-\u097F]+/, '').replace(stray, '').replace(/(\w)- (?=[a-z0-9])/g, '$1-')).join('\n')
  t = t.replace(/\bhttps?\s*:\s*\/\s*\/\s*/gi, (m) => m.replace(/\s+/g, ''))
  t = t.replace(/\bwww\s*\.\s*/gi, 'www.')
  t = t.replace(new RegExp(`([A-Za-z0-9-])\\s*\\.\\s+(${TLDS})\\b`, 'g'), '$1.$2')
  return t.trim()
}

/** Read every word in the image. onProgress(stage, fraction) - stages: 'load', 'read'. */
export async function readImage(img, { hindi = false, onProgress } = {}) {
  const started = performance.now()
  listener = (m) => {
    if (m.status === 'recognizing text') onProgress?.('read', m.progress)
    else if (typeof m.progress === 'number') onProgress?.('load', m.progress, m.status)
  }
  const worker = await getWorker(hindi ? ['eng', 'hin'] : ['eng'])
  const { canvas, scale, dark } = prepare(img)
  onProgress?.('read', 0)
  const { data } = await worker.recognize(canvas, {}, { text: true, blocks: true })
  listener = null
  const lines = [] // each: array of words, or null between paragraphs
  for (const block of data.blocks || []) {
    for (const para of block.paragraphs || []) {
      for (const line of para.lines || []) {
        const ws = []
        for (const wd of line.words || []) {
          const b = wd.bbox
          if (!wd.text?.trim() || wd.confidence < 20) continue
          ws.push({ text: wd.text, conf: wd.confidence, x0: b.x0 / scale, y0: b.y0 / scale, x1: b.x1 / scale, y1: b.y1 / scale })
        }
        if (ws.length) lines.push(ws)
      }
      lines.push(null)
    }
  }
  const words = lines.filter(Boolean).flat()
  return { words, lines, dark, ms: performance.now() - started }
}
