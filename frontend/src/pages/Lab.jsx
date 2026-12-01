import { useEffect, useState } from 'react'
import { TriangleAlert } from 'lucide-react'
import { Confusion, Importance, MetricTable, PRChart } from '../dashboard/LabCharts'
import { Eyebrow, Reveal, SectionTitle, pct } from '../components/ui'
import { api } from '../services/api'

const asRows = (models) => Object.entries(models).map(([name, v]) => ({ name, ...v }))
const f3 = (v) => (v == null ? '—' : v.toFixed(3))

function Sources({ items }) {
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-sm min-w-[640px]">
        <thead><tr className="border-b-[1.5px] border-ink text-left">{['Modality', 'Dataset', 'Kind', 'Licence', 'Used for'].map((h) => <th key={h} className="py-2 pr-4 eyebrow font-normal">{h}</th>)}</tr></thead>
        <tbody>{items.map((d) => (
          <tr key={d.name} className="border-b border-ink/15">
            <td className="py-2.5 pr-4 font-mono text-xs uppercase tracking-wider">{d.modality}</td>
            <td className="py-2.5 pr-4">{d.url ? <a href={d.url} target="_blank" rel="noreferrer" className="underline decoration-signal/60 underline-offset-4 hover:text-signal">{d.name}</a> : d.name}</td>
            <td className={`py-2.5 pr-4 font-mono text-xs ${d.kind === 'real' ? 'text-teal' : 'text-ink2'}`}>{d.kind === 'rules' ? 'rule book' : d.kind}</td>
            <td className="py-2.5 pr-4 text-xs text-ink2">{d.licence}</td>
            <td className="py-2.5 text-xs">{d.use}</td>
          </tr>))}</tbody>
      </table>
    </div>
  )
}

function EvalCard({ title, e, sub, alone }) {
  const [open, setOpen] = useState(false)
  if (!e) return null
  return (
    <div className="border border-ink/40 p-5 bg-paper shadow-[var(--shadow-paper)]">
      <Eyebrow>{title}</Eyebrow>
      <div className="flex items-baseline gap-3 mt-2"><span className="font-display text-5xl tabular-nums">{e.correct}<span className="text-2xl text-muted">/{e.n}</span></span><span className="font-mono text-xs text-muted">correct</span></div>
      <div className="font-mono text-xs mt-2 space-x-4"><span className={e.missed_scams ? 'text-signal' : 'text-teal'}>missed scams {e.missed_scams}</span><span className={e.false_alarms ? 'text-ochre' : 'text-teal'}>false alarms {e.false_alarms}</span></div>
      {alone && <p className="font-mono text-[11px] text-muted mt-2">model alone: {alone.correct}/{alone.n} · {alone.false_alarms} false alarms · {alone.missed_scams} missed</p>}
      {sub && <p className="text-xs text-ink2 mt-3 leading-relaxed">{sub}</p>}
      {e.misses?.length > 0 && (
        <button onClick={() => setOpen(!open)} className="chip mt-4">{open ? 'hide' : 'show'} {e.misses.length === 1 ? 'the mistake' : `the ${e.misses.length} mistakes`}</button>
      )}
      {open && <ul className="mt-3 space-y-2 fade-in">{e.misses.map((m, i) => (
        <li key={i} className={`text-xs leading-snug px-3 py-2 border ${m.label ? 'border-signal/40 bg-signal/5' : 'border-ochre/45 bg-ochre/5'}`}>
          <span className="typed text-muted">{m.label ? 'scam scored' : 'genuine scored'} <b className="text-ink tabular-nums">{m.score}</b></span><br />{m.input}
        </li>))}</ul>}
    </div>
  )
}

function Block({ no, title, children }) {
  return (
    <Reveal className="mb-20 md:mb-28">
      <div className="flex items-baseline gap-5 mb-10 pb-4 border-b border-ink"><h3 className="display text-[2.6rem] md:text-[3.4rem]">{title}</h3></div>
      {children}
    </Reveal>
  )
}

function RuleBook({ rules }) {
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-sm min-w-[640px]">
        <thead><tr className="border-b-[1.5px] border-ink text-left">{['Rule', ...(rules[0]?.group ? ['Group'] : []), 'Points', 'Fires when'].map((h) => <th key={h} className="py-2 pr-4 eyebrow font-normal">{h}</th>)}</tr></thead>
        <tbody>{rules.map((r) => (
          <tr key={r.id} className="border-b border-ink/15 align-baseline">
            <td className="py-2.5 pr-4 font-medium">{r.label}</td>
            {r.group && <td className="py-2.5 pr-4 font-mono text-xs text-ink2">{r.group}</td>}
            <td className="py-2.5 pr-4 font-mono text-xs text-signal tabular-nums whitespace-nowrap">+{r.points}</td>
            <td className="py-2.5 text-xs text-ink2">{r.when}</td>
          </tr>))}</tbody>
      </table>
    </div>
  )
}

function FusionExample({ weights }) {
  // worked example computed from the live weights, so the page can never drift from the code
  const risks = { message: 95, transaction: 10 }
  const w = Object.keys(risks).reduce((t, k) => t + weights[k], 0)
  const weighted = Object.entries(risks).reduce((t, [k, r]) => t + (weights[k] / w) * r, 0)
  const strongest = Math.max(...Object.values(risks))
  const combined = 0.5 * weighted + 0.5 * strongest
  const row = 'grid grid-cols-[1fr_auto] gap-6 py-2 border-b border-dashed border-ink/20'
  return (
    <div className="typed text-[13px] bg-paper2 border border-ink/25 p-6 shadow-[var(--shadow-paper)] max-w-md">
      <p className="label mb-3">Worked example</p>
      <div className={row}><span>message risk</span><span className="tabular-nums">95</span></div>
      <div className={row}><span>transaction risk (routine payment)</span><span className="tabular-nums">10</span></div>
      <div className={row}><span>weighted mean ({weights.message} : {weights.transaction})</span><span className="tabular-nums">{weighted.toFixed(1)}</span></div>
      <div className={row}><span>strongest signal</span><span className="tabular-nums">{strongest}</span></div>
      <div className="grid grid-cols-[1fr_auto] gap-6 pt-3 font-semibold"><span>combined = ½ · {weighted.toFixed(1)} + ½ · {strongest}</span><span className="tabular-nums text-signal">{combined.toFixed(1)}</span></div>
      <p className="mt-4 text-[11px] text-muted font-sans leading-relaxed">A plain weighted average would have said {weighted.toFixed(0)} — the scam message would have been averaged away by an ordinary payment.</p>
    </div>
  )
}

export default function Lab() {
  const [d, setD] = useState(null)
  const [err, setErr] = useState(null)
  useEffect(() => { api.models().then(setD).catch((e) => setErr(e.message)) }, [])
  if (err) return <p className="font-mono text-signal">{err}</p>
  if (!d) return <p className="eyebrow">Warming up the lab…</p>
  const m = d.metrics
  const T = m.transactions, M = m.messages, U = m.urls, F = m.fusion, Q = m.qr, A = m.atlas
  const MB = M.models[M.best], MR = M.with_rules_test
  const ext = M.external_test
  const sv = m.shap_verification || {}
  return (
    <div>
      <Reveal><SectionTitle sub="Every number here is read from the metrics file written by the training run — nothing is typed in by hand. Preprocessing is fit on training data only, messages are split by scam campaign and URLs by domain, and the test split is touched once.">
        Show your <em className="text-signal">working.</em></SectionTitle></Reveal>

      <Reveal className="mb-16 flex gap-4 note p-5 md:p-6">
        <TriangleAlert className="text-ochre shrink-0 mt-1" size={20} />
        <div><Eyebrow className="text-ochre">How to read these numbers</Eyebrow><p className="mt-1.5 leading-relaxed max-w-prose">{m.caveat} Trained {m.generated_at}, seed {m.seed}.</p></div>
      </Reveal>

      <Reveal className="mb-20">
        <Eyebrow className="mb-4">Where the data comes from</Eyebrow>
        <Sources items={m.data_sources || []} />
        {sv.url_tree_shap != null && <p className="eyebrow mt-4 normal-case tracking-wide">SHAP check: the API's explanation values differ from the shap library by at most {(() => { const v = Math.max(sv.url_tree_shap, sv.message_linear_shap); return v === 0 ? '0 (identical)' : v.toExponential(1) })()}.</p>}
      </Reveal>

      <Block title="Messages (NLP)">
        <div className="grid md:grid-cols-4 gap-px bg-ink border-[1.5px] border-ink mb-8">
          {[['Real messages', `${M.data.rows.toLocaleString()} (${M.data.scam.toLocaleString()} scam)`], ['Split key', M.split.group_key], ['Selected model', M.best.replace(/_/g, ' ')],
            ['Unseen research dataset', ext ? `${(ext.recall_with_rules * 100).toFixed(1)}% caught` : '—']].map(([k, v]) => <div key={k} className="bg-paper p-5"><Eyebrow>{k}</Eyebrow><div className="font-display text-3xl mt-1">{v}</div></div>)}
        </div>
        <MetricTable rows={asRows(M.models)} best={M.best} cols={[{ k: 'pr_auc', label: 'PR-AUC', f: f3 }, { k: 'roc_auc', label: 'ROC-AUC', f: f3 }, { k: 'precision', label: 'Precision', f: f3 }, { k: 'recall', label: 'Recall', f: f3 }, { k: 'f1', label: 'F1', f: f3 }]} />
        <p className="eyebrow mt-3 normal-case tracking-wide">Test split, text model alone · word 1–2-grams + character 3–5-grams, fit on training data only · whole scam campaigns stay inside one split.</p>

        <div className="mt-12 grid lg:grid-cols-[minmax(0,1.1fr)_minmax(0,1fr)] gap-12 items-start">
          <div>
            <h4 className="display text-3xl">The ask check</h4>
            <p className="mt-3 text-ink2 leading-relaxed max-w-prose">Public legitimate SMS is personal chat, so the text model has never seen a genuine debit alert and reads any formal notice as a scam. A scam, though, has to make you <em>do</em> something on the sender's side — open a link, call or reply, share a code, pay, install an app. When a message asks none of that, its score is capped (60 if it uses pressure words, otherwise 30). The rule can only lower a score.</p>
            <table className="mt-6 w-full font-mono text-sm">
              <thead><tr className="border-b-[1.5px] border-ink text-left">{['Test split', 'Precision', 'Recall', 'False alarms', 'Missed'].map((h) => <th key={h} className="py-2 pr-3 eyebrow font-normal">{h}</th>)}</tr></thead>
              <tbody>
                {[['model alone', MB], ['model + ask check', MR]].map(([n, r]) => r && (
                  <tr key={n} className="border-b border-ink/15"><td className="py-2.5 pr-3">{n}</td><td className="tabular-nums">{f3(r.precision)}</td><td className="tabular-nums">{f3(r.recall)}</td><td className="tabular-nums">{r.confusion.fp}</td><td className="tabular-nums">{r.confusion.fn}</td></tr>))}
              </tbody>
            </table>
            {MR && <p className="mt-4 text-sm text-ink2 leading-relaxed max-w-prose">The check costs recall on this split: {MR.capped_scams} reported scams ask nothing in their stored text. Many lost their link when the IMC'25 corpus was anonymised, and some are genuine alerts users reported by mistake. On the NCSU set, where links are intact, it catches {ext ? (ext.recall_with_rules * 100).toFixed(1) : '—'}% vs {ext ? (ext.recall * 100).toFixed(1) : '—'}% for the model alone.</p>}
          </div>
          <div><Eyebrow className="mb-3">Precision–recall, text models (test)</Eyebrow><PRChart models={M.models} yMin={0.9} /><p className="eyebrow mt-1 normal-case tracking-wide">y-axis starts at 0.9 — all four text models sit close to the top.</p></div>
        </div>

        <div className="mt-10 grid sm:grid-cols-3 gap-4 font-mono text-xs">{Object.entries(M.per_source_test || {}).map(([k, v]) => <div key={k} className="border border-ink/30 p-3"><div className="text-muted uppercase tracking-wider">{k.replace(/_/g, ' ')}</div><div className="mt-1">n {v.n} · accuracy {(v.accuracy * 100).toFixed(1)}%{v.pr_auc ? ` · PR-AUC ${v.pr_auc.toFixed(3)}` : ''}</div></div>)}</div>
        {ext && <p className="mt-6 max-w-3xl leading-relaxed"><b>Generalisation:</b> {ext.note} Source: {ext.source} — {ext.n} English messages.</p>}
        <div className="mt-10"><Eyebrow className="mb-4">Hand-written everyday checks (Indian / Hinglish) — model + ask check</Eyebrow>
          <div className="grid md:grid-cols-3 gap-5">
            <EvalCard title="Set C" e={M.blind} alone={M.checks_model_only?.blind} />
            <EvalCard title="Set B" e={M.dev2} alone={M.checks_model_only?.dev2} />
            <EvalCard title="Set A" e={M.sanity} alone={M.checks_model_only?.sanity} />
          </div>
          <p className="text-sm text-ink2 mt-5 max-w-3xl leading-relaxed">{M.sanity?.note}</p>
        </div>
        <p className="eyebrow mt-8 normal-case tracking-wide">Category classifier: {pct(M.category.accuracy)} accuracy over {M.category.classes} real-data categories (test split).</p>
        <div className="grid md:grid-cols-2 gap-12 mt-12">
          <div><Eyebrow className="mb-4">Words that push toward “scam” (LR weights)</Eyebrow><Importance items={M.global_terms.scam} nameKey="term" valueKey="weight" n={10} label="logistic-regression coefficient" /></div>
          <div><Eyebrow className="mb-4">Words that push toward “legitimate”</Eyebrow><Importance items={M.global_terms.legit} nameKey="term" valueKey="weight" n={10} label="logistic-regression coefficient" /></div>
        </div>
      </Block>

      <Block title="URLs (offline lexical analysis)">
        <div className="grid md:grid-cols-4 gap-px bg-ink border-[1.5px] border-ink mb-8">
          {[['Real URLs', `${U.data.rows.toLocaleString()} (${U.data.phishing.toLocaleString()} phishing)`], ['Distinct domains', U.data.domains.toLocaleString()], ['Split key', U.split.group_key], ['Selected model', U.best.replace(/_/g, ' ')]].map(([k, v]) => <div key={k} className="bg-paper p-5"><Eyebrow>{k}</Eyebrow><div className="font-display text-3xl mt-1">{v}</div></div>)}
        </div>
        <MetricTable rows={asRows(U.models)} best={U.best} cols={[{ k: 'pr_auc', label: 'PR-AUC', f: f3 }, { k: 'roc_auc', label: 'ROC-AUC', f: f3 }, { k: 'precision', label: 'Precision', f: f3 }, { k: 'recall', label: 'Recall', f: f3 }, { k: 'accuracy', label: 'Accuracy', f: f3 }]} />
        <p className="eyebrow mt-3 normal-case tracking-wide">Test domains never appear in training · ensemble = mean of XGBoost on 29 lexical features and logistic regression on character 3–5-grams · scheme and "www." are not inputs.</p>
        <div className="grid lg:grid-cols-2 gap-12 mt-12">
          <div><Eyebrow className="mb-3">Precision–recall curves (test)</Eyebrow><PRChart models={U.models} yMin={0.6} /><p className="eyebrow mt-1 normal-case tracking-wide">y-axis starts at 0.6.</p></div>
          <div className="space-y-10">
            <Confusion m={U.models[U.best].confusion} labels={['legitimate', 'phishing']} title={`Confusion matrix — ${U.best.replace(/_/g, ' ')} (test)`} />
            <div><Eyebrow className="mb-4">Global SHAP — XGBoost, test sample</Eyebrow><Importance items={U.global_shap} n={8} /></div>
          </div>
        </div>
        <div className="mt-12"><Eyebrow className="mb-4">Hand-written checks — model + rules (reputation list, executable, raw IP, shortener)</Eyebrow>
          <div className="grid md:grid-cols-3 gap-5">
            <EvalCard title="Set C" e={U.blind_with_rules} alone={U.checks_model_only?.blind} />
            <EvalCard title="Set B" e={U.dev2_with_rules} alone={U.checks_model_only?.dev2} />
            <EvalCard title="Set A" e={U.sanity_with_rules} alone={U.checks_model_only?.sanity} />
          </div>
        </div>
      </Block>

      <Block title="Transactions — a public rule book">
        <p className="mb-8 max-w-3xl text-ink2 leading-relaxed">There is no public, real, labelled transaction dataset to learn from, and a model trained on invented payments would only look accurate. So every payment is checked against the rules below, the way a bank analyst would. Each rule that fires adds its points; transaction risk is the sum, capped at 100. Behaviour risk counts the behaviour rules only.</p>
        <RuleBook rules={T.rules} />
        <p className="eyebrow mt-4 normal-case tracking-wide">{T.note}</p>
      </Block>

      {Q && (
        <Block title="QR codes — a public rule book">
          <p className="mb-8 max-w-3xl text-ink2 leading-relaxed">A screenshot's QR code is decoded in the browser and only its text is sent. For UPI and Bharat QR payment codes, the payee, amount and note are read out and checked against these rules. The fact behind the heaviest rule: a pay code can only move money out of the account that scans it.</p>
          <RuleBook rules={Q.rules} />
          <p className="eyebrow mt-4 normal-case tracking-wide">{Q.note}</p>
        </Block>
      )}

      {A && (
        <Block title="The Scam Atlas (unsupervised)">
          <p className="mb-8 max-w-3xl text-ink2 leading-relaxed">{A.n.toLocaleString('en-IN')} real messages, no labels used. {A.method} The map only illustrates resemblance; it never changes a score.</p>
          <div className="overflow-x-auto">
            <table className="w-full text-sm min-w-[640px]">
              <thead><tr className="border-b-[1.5px] border-ink text-left">{['Territory', 'Messages', 'Reported scams', 'Most distinctive words'].map((h) => <th key={h} className="py-2 pr-4 eyebrow font-normal">{h}</th>)}</tr></thead>
              <tbody>{[...A.territories].sort((a, b) => b.size - a.size).map((t) => (
                <tr key={t.name} className="border-b border-ink/15 align-baseline">
                  <td className="py-2 pr-4 font-hand text-[1.3rem] leading-none">{t.name}</td>
                  <td className="py-2 pr-4 font-mono text-xs tabular-nums">{t.size.toLocaleString('en-IN')}</td>
                  <td className="py-2 pr-4 font-mono text-xs tabular-nums">{Math.round(t.scam_share * 100)}%</td>
                  <td className="py-2 text-xs text-ink2">{t.top_words.slice(0, 5).join(', ')}</td>
                </tr>))}</tbody>
            </table>
          </div>
        </Block>
      )}

      <Block title="Combining the signals">
        <div className="grid lg:grid-cols-[minmax(0,1.1fr)_minmax(0,1fr)] gap-12 items-start">
          <div>
            <p className="max-w-prose text-ink2 leading-relaxed">{F.note}</p>
            <p className="mt-6 typed text-[15px] leading-relaxed">{F.formula}</p>
            <p className="mt-6 eyebrow normal-case tracking-wide">Weights: {Object.entries(F.weights).map(([k, v]) => `${k} ${v}`).join(' · ')} — re-normalised over the signals actually supplied.</p>
          </div>
          <FusionExample weights={F.weights} />
        </div>
      </Block>
    </div>
  )
}
