import { useCallback, useEffect, useRef, useState } from 'react'
import { Check, ImageUp, Layers, LoaderCircle, Lock, Minus, RotateCcw, ScanQrCode, ScanText, TriangleAlert, X } from 'lucide-react'
import { ocrReady, loadImage, readImage, tidyText } from './ocr'
import { decodeQr, describeQr } from './qr'
import { prefersReducedMotion } from '../components/ui'

export const SCREENSHOT_EXAMPLES = [
  { id: 'cashback-qr', label: 'Cashback QR', src: '/samples/cashback-qr.png' },
  { id: 'parcel-sms', label: 'Parcel SMS', src: '/samples/parcel-sms.png' },
  { id: 'shop-qr', label: 'Shop counter QR', src: '/samples/shop-qr.png' },
  { id: 'bank-alert', label: 'Bank alert', src: '/samples/bank-alert.png' },
]

const CUE = /(https?:|www\.|\.(com|in|top|xyz|info|online|site|live|co|net|org|link|ly|me|app|io|shop|vip|icu)\b|\d{10,}|₹|^rs\.?$|inr)/i
const LOG_ICON = { run: LoaderCircle, ok: Check, none: Minus, fail: X }

function upiPreview(data) {
  if (!/^upi:\/\//i.test(data || '')) return null
  try {
    const q = new URLSearchParams(data.split('?')[1] || '')
    return { pa: q.get('pa'), pn: q.get('pn'), am: q.get('am') }
  } catch { return null }
}

function Corners() {
  return (
    <>
      <span className="photo-corner left-1.5 top-1.5" />
      <span className="photo-corner right-1.5 top-1.5 rotate-90" />
      <span className="photo-corner left-1.5 bottom-1.5 -rotate-90" />
      <span className="photo-corner right-1.5 bottom-1.5 rotate-180" />
    </>
  )
}

export default function ScreenshotDesk({ file, onFileUsed, onExamine, examining }) {
  const [stage, setStage] = useState('idle') // idle | reading | done | failed
  const [photo, setPhoto] = useState(null)
  const [log, setLog] = useState([])
  const [progress, setProgress] = useState({ phase: 'load', p: 0 })
  const [words, setWords] = useState([])
  const [qr, setQr] = useState(null)
  const [transcript, setTranscript] = useState('')
  const [failMsg, setFailMsg] = useState('')
  const [hindi, setHindi] = useState(false)
  const [drag, setDrag] = useState(false)
  const runId = useRef(0)
  const original = useRef('')
  const fileInput = useRef(null)

  const step = (key, label) => setLog((l) => [...l.filter((x) => x.key !== key), { key, label, status: 'run' }])
  const mark = (key, status, note, label) => setLog((l) => l.map((x) => (x.key === key ? { ...x, status, note, label: label || x.label } : x)))

  const process = useCallback(async (f) => {
    if (!f) return
    if (!f.type?.startsWith('image/')) { setStage('failed'); setFailMsg('That file is not an image. Use a PNG or JPG screenshot.'); return }
    if (f.size > 15e6) { setStage('failed'); setFailMsg('That image is larger than 15 MB. Crop it to the message and try again.'); return }
    const id = ++runId.current
    const url = URL.createObjectURL(f)
    setPhoto((old) => { if (old?.url) URL.revokeObjectURL(old.url); return null })
    setStage('reading'); setWords([]); setQr(null); setTranscript(''); setLog([]); setFailMsg(''); setProgress({ phase: 'load', p: 0 })
    let current = 'open'
    try {
      step('open', 'Opening the screenshot')
      const img = await loadImage(url)
      if (id !== runId.current) return
      setPhoto({ url, w: img.naturalWidth, h: img.naturalHeight })
      mark('open', 'ok', `${img.naturalWidth} × ${img.naturalHeight}`)

      current = 'qr'; step('qr', 'Looking for a QR code')
      const q = await decodeQr(img)
      if (id !== runId.current) return
      setQr(q ? { ...q, kind: describeQr(q.data) } : null)
      mark('qr', q ? 'ok' : 'none', q ? `found ${describeQr(q.data)}` : 'none in this image')

      current = 'ocr'; step('ocr', ocrReady() ? 'Reading the text' : 'Loading the reader (first time only, about 7 MB)')
      const r = await readImage(img, {
        hindi,
        onProgress: (phase, p) => {
          if (id !== runId.current) return
          setProgress({ phase, p })
          if (phase === 'read') setLog((l) => l.map((x) => (x.key === 'ocr' ? { ...x, label: 'Reading the text', note: `${Math.round(p * 100)}%` } : x)))
        },
      })
      if (id !== runId.current) return
      const pad = q ? Math.max(12, (q.box.x1 - q.box.x0) * 0.12) : 0 // the quiet zone around a QR yields junk "words" too
      const inQr = (w) => q && w.x1 > q.box.x0 - pad && w.x0 < q.box.x1 + pad && w.y1 > q.box.y0 - pad && w.y0 < q.box.y1 + pad
        && (w.x1 - w.x0) < (q.box.x1 - q.box.x0) * 1.3
      const lines = r.lines.map((ln) => (ln ? ln.filter((w) => !inQr(w)).map((w) => w.text).join(' ') : ''))
      const kept = r.words.filter((w) => !inQr(w))
      const text = tidyText(lines)
      const conf = kept.length ? Math.round(kept.reduce((s, w) => s + w.conf, 0) / kept.length) : 0
      setWords(kept.sort((a, b) => a.y0 - b.y0 || a.x0 - b.x0))
      setTranscript(text); original.current = text
      mark('ocr', kept.length ? 'ok' : 'none', kept.length ? `${kept.length} words · ${conf}% average confidence · ${(r.ms / 1000).toFixed(1)} s${r.dark ? ' · dark mode handled' : ''}` : 'no readable text')
      if (!text && !q) { setStage('failed'); setFailMsg('No readable text or QR code was found. Try a sharper, uncropped screenshot — or paste the text on the Quick check tab.'); return }
      setStage('done')

      current = 'exam'; step('exam', 'Examining it as one case')
      await onExamine(text || null, q?.data || null)
      if (id === runId.current) mark('exam', 'ok', 'report below')
    } catch (e) {
      if (id !== runId.current) return
      mark(current, 'fail', e?.message || 'failed')
      setStage((s) => (s === 'done' ? s : 'failed'))
      setFailMsg(e?.message || 'Something went wrong while reading this image.')
    }
  }, [hindi, onExamine])

  // a screenshot pasted or dropped elsewhere on the desk
  useEffect(() => { if (file) { process(file); onFileUsed?.() } }, [file]) // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    const onPaste = (e) => {
      const item = [...(e.clipboardData?.items || [])].find((i) => i.type.startsWith('image/'))
      if (!item || stage === 'reading') return
      e.preventDefault()
      process(item.getAsFile())
    }
    window.addEventListener('paste', onPaste)
    return () => window.removeEventListener('paste', onPaste)
  }, [process, stage])

  useEffect(() => () => { if (photo?.url) URL.revokeObjectURL(photo.url) }, [photo?.url])

  const tryExample = async (ex) => {
    try {
      const b = await (await fetch(ex.src)).blob()
      process(new File([b], `${ex.id}.png`, { type: b.type || 'image/png' }))
    } catch { setStage('failed'); setFailMsg('The example image could not be loaded.') }
  }
  const restart = () => { runId.current++; setStage('idle'); setLog([]); setWords([]); setQr(null); setTranscript(''); setPhoto((old) => { if (old?.url) URL.revokeObjectURL(old.url); return null }) }
  const dropProps = {
    onDragOver: (e) => { e.preventDefault(); setDrag(true) },
    onDragLeave: () => setDrag(false),
    onDrop: (e) => { e.preventDefault(); setDrag(false); process([...e.dataTransfer.files].find((f) => f.type.startsWith('image/')) || e.dataTransfer.files[0]) },
  }

  const coarse = typeof window !== 'undefined' && window.matchMedia?.('(pointer: coarse)').matches
  if (stage === 'idle' || (stage === 'failed' && !photo)) {
    return (
      <div {...dropProps} className={`relative border-[1.5px] border-dashed p-6 md:p-10 transition-colors duration-300 ${drag ? 'border-signal bg-signal/[.05]' : 'border-ink/35'}`}>
        <div className="grid md:grid-cols-[minmax(0,1.2fr)_minmax(0,1fr)] gap-10 items-center">
          <div>
            <p className="font-hand text-[2.7rem] md:text-[3.2rem] leading-[0.95] text-ink2 -rotate-1">{drag ? 'Let go — reading it now' : coarse ? 'Pick the screenshot' : 'Drop the screenshot here'}</p>
            <p className="mt-4 text-ink2 leading-relaxed max-w-[48ch]">A WhatsApp chat, an SMS or an e-mail. Its text is read and any QR code decoded right here in your browser, then everything is examined as one case.</p>
            <div className="mt-7 flex flex-wrap items-center gap-x-5 gap-y-3">
              <button type="button" className="btn" onClick={() => fileInput.current?.click()}><ImageUp size={16} /><span>Choose a screenshot</span></button>
              <input ref={fileInput} type="file" accept="image/*" className="sr-only" tabIndex={-1} onChange={(e) => { process(e.target.files?.[0]); e.target.value = '' }} />
              <span className="text-sm text-muted">or paste it: <kbd>Ctrl</kbd> <kbd>V</kbd> · <kbd>⌘</kbd> <kbd>V</kbd></span>
            </div>
            <label className="mt-6 inline-flex items-center gap-2.5 text-sm text-ink2 cursor-pointer select-none">
              <input type="checkbox" checked={hindi} onChange={(e) => setHindi(e.target.checked)} className="w-4 h-4 accent-[rgb(var(--signal))]" />
              Also read Hindi (Devanagari) — slower
            </label>
            {stage === 'failed' && <p className="mt-5 note px-3 py-2 text-sm flex gap-2" role="alert"><TriangleAlert size={15} className="text-ochre shrink-0 mt-0.5" />{failMsg}</p>}
          </div>
          <ol className="space-y-6">
            {[[ScanText, 'Read on your device', 'Tesseract OCR runs inside this tab. Dark-mode screenshots are handled.'],
              [ScanQrCode, 'QR codes decoded', 'UPI payment codes are unpacked: who gets paid, how much, and with what note.'],
              [Layers, 'Examined as one case', 'Text, links and the QR are scored together and explained on one report.']].map(([I, h, p], i) => (
              <li key={h} className="grid grid-cols-[2.5rem_1fr] gap-3 items-start">
                <span className="relative w-10 h-10 grid place-items-center border border-ink/50 rounded-full"><I size={17} strokeWidth={1.6} /><span className="absolute -top-1.5 -right-1.5 typed text-[10px] bg-paper px-0.5 text-signal">{i + 1}</span></span>
                <div><p className="font-semibold text-[15px]">{h}</p><p className="text-sm text-ink2 mt-0.5 leading-snug">{p}</p></div>
              </li>
            ))}
          </ol>
        </div>
        <div className="mt-9 pt-5 border-t border-dashed border-ink/25 flex flex-wrap items-center gap-2.5">
          <span className="text-sm text-ink2 mr-1">Or try an example screenshot:</span>
          {SCREENSHOT_EXAMPLES.map((ex) => (
            <button key={ex.id} type="button" onClick={() => tryExample(ex)} className="chip normal-case tracking-normal text-[12px] font-sans py-1 pl-1">
              <img src={ex.src} alt="" className="w-5 h-8 object-cover object-top rounded-[3px] border border-ink/30" />{ex.label}
            </button>
          ))}
        </div>
        <p className="mt-5 flex items-start gap-2 text-sm text-teal"><Lock size={15} className="mt-0.5 shrink-0" />The image never leaves this browser. Only the recovered text, and the text inside a QR code, is sent for examination.</p>
      </div>
    )
  }

  const reduced = prefersReducedMotion()
  const beamTop = progress.phase === 'read' ? progress.p * 100 - 11 : -11
  const upi = upiPreview(qr?.data)
  const edited = transcript.trim() !== original.current.trim()
  return (
    <div {...dropProps} className={`grid lg:grid-cols-[minmax(0,0.9fr)_minmax(0,1.1fr)] gap-10 lg:gap-14 items-start ${drag ? 'outline-dashed outline-2 outline-signal/60 outline-offset-8' : ''}`}>
      <figure className="justify-self-center max-w-full">
        <div className="relative bg-paper p-3.5 pb-14 border border-ink/20 shadow-[var(--shadow-lift)] -rotate-[0.8deg] max-w-full">
          <Corners />
          <div className="relative inline-block align-top max-w-full">
            {photo ? <img src={photo.url} alt="The screenshot being examined" className="block max-w-full max-h-[560px] w-auto h-auto" /> : <div className="w-[260px] h-[420px] bg-paper2" />}
            {stage === 'reading' && photo && <div className="beam" style={{ top: `${beamTop}%` }} />}
            {photo && stage !== 'reading' && (
              <svg viewBox={`0 0 ${photo.w} ${photo.h}`} preserveAspectRatio="none" className="absolute inset-0 w-full h-full pointer-events-none" aria-hidden>
                {words.map((w, i) => {
                  const cue = CUE.test(w.text)
                  const low = w.conf < 60
                  return (
                    <rect key={i} x={w.x0 - 2} y={w.y0 - 2} width={w.x1 - w.x0 + 4} height={w.y1 - w.y0 + 4} rx="2"
                      fill={cue ? 'rgb(var(--signal) / .12)' : 'rgb(var(--marker) / .14)'}
                      stroke={cue ? 'rgb(var(--signal))' : low ? 'rgb(var(--ochre))' : 'rgb(var(--ink) / .45)'} strokeWidth={cue ? 1.6 : 1}
                      strokeDasharray={low && !cue ? '3 2' : undefined} vectorEffect="non-scaling-stroke"
                      className={reduced ? '' : 'box-in'} style={{ '--d': `${Math.min(0.9, (i / Math.max(words.length, 1)) * 0.9)}s` }} />
                  )
                })}
                {qr && <rect x={qr.box.x0 - 6} y={qr.box.y0 - 6} width={qr.box.x1 - qr.box.x0 + 12} height={qr.box.y1 - qr.box.y0 + 12} fill="none"
                  stroke="rgb(var(--signal))" strokeWidth="2.6" vectorEffect="non-scaling-stroke" className={reduced ? '' : 'box-in'} />}
              </svg>
            )}
            {photo && qr && stage !== 'reading' && (
              <span className="absolute typed text-[10px] uppercase tracking-[0.14em] bg-signal text-paper px-2 py-0.5 whitespace-nowrap fade-in"
                style={{ left: `${(qr.box.x0 / photo.w) * 100}%`, top: `calc(${(qr.box.y0 / photo.h) * 100}% - 26px)` }}>QR · {qr.kind}</span>
            )}
          </div>
          <figcaption className="absolute left-4 right-4 bottom-3.5 font-hand text-[1.35rem] text-ink2 truncate">Exhibit B — read on this device</figcaption>
        </div>
      </figure>

      <div className="min-w-0">
        <h4 className="display text-[2.2rem] leading-none">Recovery log</h4>
        <ol className="mt-5 typed text-[13px] space-y-3" aria-live="polite">
          {log.map((l) => {
            const I = LOG_ICON[l.status]
            return (
              <li key={l.key} className="grid grid-cols-[1.25rem_1fr] gap-2.5 items-start rise-in">
                <I size={15} className={`mt-0.5 ${l.status === 'run' ? 'animate-spin text-muted' : l.status === 'ok' ? 'text-teal' : l.status === 'fail' ? 'text-signal' : 'text-muted'}`} />
                <span><span className="text-ink">{l.label}</span>{l.note && <span className="text-muted"> — {l.note}</span>}
                  {l.key === 'ocr' && l.status === 'run' && progress.phase === 'read' && (
                    <span className="block mt-1.5 h-[3px] bg-ink/10 rounded-full overflow-hidden max-w-[260px]"><span className="block h-full bg-signal transition-[width] duration-200" style={{ width: `${progress.p * 100}%` }} /></span>
                  )}
                </span>
              </li>
            )
          })}
        </ol>

        {qr && stage !== 'reading' && (
          <div className="mt-6 border border-ink/30 bg-paper2/60 px-4 py-3 fade-in">
            <p className="typed text-[11px] text-muted break-all line-clamp-2">{qr.data}</p>
            {upi && <p className="mt-1.5 text-[14px]">Pays <b>{upi.pn || upi.pa}</b>{upi.pn && upi.pa ? <span className="typed text-[12px] text-muted"> ({upi.pa})</span> : null}{upi.am ? <> · <b>₹{Number(upi.am).toLocaleString('en-IN')}</b></> : null}</p>}
            {upi && <p className="mt-1 font-hand text-[1.45rem] leading-tight text-signal">QR scan karne se paise sirf jaate hain, aate kabhi nahi.</p>}
          </div>
        )}

        {stage === 'done' && (
          <div className="mt-8 fade-in">
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <label htmlFor="transcript" className="text-[15px] font-semibold">Recovered transcript</label>
              <span className="typed text-[10.5px] text-muted">{edited ? 'edited — examine again to use your changes' : 'edit it if a word was misread'}</span>
            </div>
            <textarea id="transcript" value={transcript} onChange={(e) => setTranscript(e.target.value)} rows={Math.min(9, Math.max(4, Math.ceil(transcript.length / 52)))} maxLength={4000}
              className="ruled mt-3 w-full bg-transparent border-0 outline-none resize-y font-mono text-[14px] p-0 focus:bg-signal/5 transition-colors" />
            <div className="mt-5 flex flex-wrap gap-3">
              <button type="button" className="btn" disabled={examining || !edited || !transcript.trim()} onClick={async () => { original.current = transcript; step('exam', 'Examining your edited transcript'); await onExamine(transcript.trim(), qr?.data || null); mark('exam', 'ok', 'report below') }}>
                {examining ? <LoaderCircle size={16} className="animate-spin" /> : <ScanText size={16} />}<span>Examine again</span>
              </button>
              <button type="button" className="btn btn-ghost" onClick={restart}><RotateCcw size={15} /><span>Use another screenshot</span></button>
            </div>
          </div>
        )}
        {stage === 'failed' && (
          <div className="mt-8">
            <p className="note px-3 py-2 text-sm flex gap-2" role="alert"><TriangleAlert size={15} className="text-ochre shrink-0 mt-0.5" />{failMsg}</p>
            <button type="button" className="btn btn-ghost mt-4" onClick={restart}><RotateCcw size={15} /><span>Try another screenshot</span></button>
          </div>
        )}
        <p className="mt-8 flex items-start gap-2 text-[13px] text-teal"><Lock size={14} className="mt-0.5 shrink-0" />Read in this tab. The image itself is never uploaded.</p>
      </div>
    </div>
  )
}
