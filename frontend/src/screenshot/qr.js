/* QR decoding in the browser: the platform BarcodeDetector where it exists, jsQR everywhere else. */

async function withBarcodeDetector(img) {
  if (!('BarcodeDetector' in window)) return null
  try {
    const formats = await window.BarcodeDetector.getSupportedFormats()
    if (!formats.includes('qr_code')) return null
    const codes = await new window.BarcodeDetector({ formats: ['qr_code'] }).detect(img)
    if (!codes.length) return null
    const b = codes[0].boundingBox
    return { data: codes[0].rawValue, box: { x0: b.x, y0: b.y, x1: b.x + b.width, y1: b.y + b.height } }
  } catch {
    return null
  }
}

async function withJsQr(img) {
  const { default: jsQR } = await import('jsqr')
  const w0 = img.naturalWidth, h0 = img.naturalHeight
  for (const side of [1400, 2600]) {
    const s = Math.min(1, side / Math.max(w0, h0))
    const w = Math.round(w0 * s), h = Math.round(h0 * s)
    const c = document.createElement('canvas')
    c.width = w; c.height = h
    const ctx = c.getContext('2d', { willReadFrequently: true })
    ctx.drawImage(img, 0, 0, w, h)
    const r = jsQR(ctx.getImageData(0, 0, w, h).data, w, h, { inversionAttempts: 'attemptBoth' })
    if (r?.data) {
      const pts = [r.location.topLeftCorner, r.location.topRightCorner, r.location.bottomLeftCorner, r.location.bottomRightCorner]
      const xs = pts.map((p) => p.x / s), ys = pts.map((p) => p.y / s)
      return { data: r.data, box: { x0: Math.min(...xs), y0: Math.min(...ys), x1: Math.max(...xs), y1: Math.max(...ys) } }
    }
    if (s === 1) break
  }
  return null
}

export async function decodeQr(img) {
  return (await withBarcodeDetector(img)) || (await withJsQr(img))
}

/** A short human description of what a QR payload is, for the recovery log. */
export function describeQr(data) {
  const d = (data || '').trim().toLowerCase()
  if (d.startsWith('upi://mandate')) return 'a UPI AutoPay mandate'
  if (d.startsWith('upi://')) return 'a UPI payment code'
  if (d.startsWith('000201')) return 'a Bharat QR payment code'
  if (/^(https?:\/\/|www\.)/.test(d)) return 'a link'
  if (d.startsWith('tel:')) return 'a phone number'
  if (d.startsWith('wifi:')) return 'Wi-Fi details'
  return 'plain text'
}
