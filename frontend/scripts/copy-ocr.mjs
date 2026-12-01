// Copies the OCR engine (tesseract.js worker + wasm core + English/Hindi models) into public/ocr,
// so screenshots are read entirely in the browser without contacting any CDN. Runs before dev/build.
import { cpSync, existsSync, mkdirSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const nm = join(root, 'node_modules')
const out = join(root, 'public', 'ocr')
const files = [
  ['tesseract.js/dist/worker.min.js', 'worker.min.js'],
  ['tesseract.js-core/tesseract-core-lstm.wasm.js', 'core/tesseract-core-lstm.wasm.js'],
  ['tesseract.js-core/tesseract-core-simd-lstm.wasm.js', 'core/tesseract-core-simd-lstm.wasm.js'],
  ['tesseract.js-core/tesseract-core-relaxedsimd-lstm.wasm.js', 'core/tesseract-core-relaxedsimd-lstm.wasm.js'],
  ['@tesseract.js-data/eng/4.0.0_best_int/eng.traineddata.gz', 'lang/eng.traineddata.gz'],
  ['@tesseract.js-data/hin/4.0.0_best_int/hin.traineddata.gz', 'lang/hin.traineddata.gz'],
]
for (const [from, to] of files) {
  const src = join(nm, from), dst = join(out, to)
  if (!existsSync(src)) { console.error(`copy-ocr: missing ${from} - run npm install`); process.exit(1) }
  mkdirSync(dirname(dst), { recursive: true })
  cpSync(src, dst)
}
console.log(`copy-ocr: OCR engine ready in public/ocr (${files.length} files)`)
