# ScamShield AI
Explainable multimodal scam detection & risk intelligence (FastAPI + scikit-learn / XGBoost + SHAP + React).
Every model is trained only on real, published datasets. Nothing is generated.

**Highlights**
- **Screenshot desk** - drop or paste a WhatsApp / SMS screenshot. Text is read with OCR (Tesseract, self-hosted) and any QR code is
  decoded *inside the browser*; the image is never uploaded. UPI QR codes are unpacked (payee, amount, note) and checked by a rule book
  built on one fact: a UPI pay code can only send money out - "scan to receive" is always a scam.
- **Scam Atlas** - a survey map of 18,453 real messages (t-SNE of TF-IDF, k-means territories such as *KYC Valley* or
  *Parcel-Held Province*). Paste anything and a pin drops among its closest real precedents.
- Explainable verdicts everywhere: exact SHAP for the models, every rule point shown, a published fusion formula.

## Run
```bash
cd backend
pip install -r requirements.txt
python -m ml.train_all                  # trains on datasets/real (~1 min), writes saved_models/
uvicorn app.main:app --port 8000        # API (docs at /docs)

cd ../frontend
npm install && npm run dev              # http://localhost:5173 (proxies /api)
# or: npm run build  -> backend serves frontend/dist at http://localhost:8000
```
Optional: `python scripts/build_real_datasets.py` rebuilds `datasets/real/` from the original sources,
`python scripts/inspect_dataset.py` prints columns, missingness and class balance.

## What each signal uses
| Signal | Method | Data |
|---|---|---|
| Messages | TF-IDF (word + char) → LR / NB / SVM, plus a transparent "what does it ask you to do?" check | IMC 2025 "Fishing for Smishing" (CC-BY-4.0, real scam SMS) + UCI SMS Spam Collection (real ham / spam) |
| Messages, external test | never trained on | NCSU "On SMS Phishing Tactics", IEEE S&P 2024 (MIT) |
| URLs | XGBoost on 29 lexical features + char n-gram LR (ensemble), plus reputation / executable / IP / shortener rules | PhishTank, Phishing.Database, NCSU URLs vs UNB ISCX-URL-2016 benign, curated link lists, OpenDNS / Alexa top domains |
| Transactions | public rule book (13 rules, points add up) | none — no public, real, labelled transaction data exists |
| QR codes (from screenshots) | decoded in the browser (BarcodeDetector / jsQR); UPI & Bharat QR rule book (8 rules) | none — rules only |
| Screenshot text | Tesseract OCR in the browser (English, optional Hindi) | `tesseract.js` + `@tesseract.js-data` models, copied to `frontend/public/ocr` at build |
| Scam Atlas | TF-IDF → 60-d SVD → t-SNE, k-means territories, cosine nearest neighbours | all 18,453 real messages above (no labels used) |
| Fusion | fixed formula: ½ weighted mean + ½ strongest signal | none — nothing learned |

Processed, de-duplicated copies live in `backend/datasets/real/` (committed, so builds need no network) — see `SOURCES.md` there.

## Results (from `saved_models/reports/metrics.json`)
* **Messages, test split (2,433 real messages, campaigns never shared with training):** SVM PR-AUC 0.998, precision 0.989, recall 0.982.
  With the ask check: precision 0.997, false alarms 19 → 5, recall 0.802 (see honesty notes).
* **Unseen research dataset:** 99.7% of 1,428 real scam SMS from the NCSU corpus flagged (model + ask check).
* **Hand-written everyday Indian / Hinglish checks:** 49/50, 37/40, 30/30 with the ask check (model alone: 29/50, 22/40, 18/30 —
  almost every miss was a genuine bank / delivery alert flagged as a scam).
* **URLs, test split (unseen domains):** ensemble PR-AUC 0.983, accuracy 0.944. Hand-written checks 44/44, 24/24, 18/18 with rules.
* **Taxonomy:** 4 categories supported (≥300 real examples), 2 experimental, 19 taxonomy-only (never reported as detected).

## Honesty notes (read before presenting)
* Public legitimate SMS is personal chat, so the text model alone reads any formal alert as a scam. The ask check fixes this
  for messages that ask nothing of the reader (no link, number, reply, code, payment, install, QR). It can only lower a score:
  60 cap with pressure words, 30 cap without.
* The ask check costs recall on the IMC test split (0.982 → 0.802): many IMC reports lost their link during anonymisation, and some are
  genuine alerts users reported by mistake. On NCSU, where links are intact, recall barely moves (99.8% → 99.7%).
* The hand-written check sets were looked at while writing the rules, so they are a demo-level check; the real-data numbers are the honest estimate.
* Splits are grouped (scam campaign / template, registered domain) so near-duplicates never leak into test.
* URL scheme (http/https) and "www." are not model inputs: in public corpora they reflect crawl dates, not maliciousness.
* SHAP values served by the API are exact TreeSHAP / linear SHAP; training checks them against the `shap` library (diff = 0).
* URLs are analysed lexically / offline only — never fetched. Inputs are redacted before the history DB stores them.
* Screenshots stay in the browser: OCR and QR decoding run client-side; only the recovered text and the QR's text reach the API.
  OCR is strongest on English; Hinglish reads well, Devanagari is weaker (tick "Also read Hindi").
* The Atlas is a picture of resemblance. A pin's position never changes a score; territory names come from each region's
  most distinctive words and every territory shows its real composition (% reported scams).
* Scores are operational risk indicators (bands 0-30 / 31-70 / 71-100), not calibrated probabilities. Advisory only — nothing is blocked.

## Layout
`backend/app` (routes, services, schemas, database) · `backend/ml` (features, training, message / URL / transaction rules, fusion)
· `backend/xai` (SHAP) · `frontend/src` (components, pages, dashboard, services)

## Deploy on Render (one service: API + UI)
1. Push this folder to a GitHub repo (root must contain `Dockerfile` and `render.yaml`).
2. Render dashboard → **New** → **Blueprint** → pick the repo → **Apply**.
   (Or **New → Web Service**, choose the repo, Runtime = Docker, Instance = Free, Health check path = `/api/health`.)
3. First build takes ~7 min (builds React + copies the OCR engine, trains the models and draws the Atlas inside the image from `datasets/real`).
4. Open `https://<your-service>.onrender.com` — UI and `/api` are served from the same URL, so no CORS or env vars are needed.

Notes: the free instance sleeps after ~15 min idle (first request then takes ~1 min to wake). The SQLite ledger lives on the
container's disk, so history resets on every redeploy/restart. The server uses ~360 MB RAM, inside the free 512 MB limit.
The first screenshot downloads the OCR engine (~4.5 MB gzipped) once; the browser caches it afterwards.
