// Thin fetch wrapper around the FastAPI backend (proxied through Vite in dev).
async function request(path, options = {}) {
  const res = await fetch(`/api${path}`, {
    headers: { 'Content-Type': 'application/json' },
    ...options,
  })
  if (!res.ok) {
    let detail = res.statusText
    try {
      const j = await res.json()
      detail = typeof j.detail === 'string' ? j.detail : JSON.stringify(j.detail)
    } catch { /* ignore */ }
    throw new Error(detail || `Request failed (${res.status})`)
  }
  return res.json()
}

const post = (path, body) => request(path, { method: 'POST', body: JSON.stringify(body) })

export const api = {
  health: () => request('/health'),
  analyzeMessage: (text, opts = {}) => post(`/analyze/message${opts.save === false ? '?save=false' : ''}`, { text }),
  analyzeUrl: (url, opts = {}) => post(`/analyze/url${opts.save === false ? '?save=false' : ''}`, { url }),
  analyzeTransaction: (t) => post('/analyze/transaction', t),
  analyzeComplete: (payload) => post('/analyze/complete', payload),
  analyzeQr: (payload, context) => post('/analyze/qr', { payload, context }),
  atlasLocate: (text) => post('/atlas/locate', { text }),
  history: () => request('/history'),
  clearHistory: () => request('/history', { method: 'DELETE' }),
  models: () => request('/models'),
  taxonomy: () => request('/taxonomy'),
  demoCases: () => request('/demo-cases'),
}
