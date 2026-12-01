import { Lock } from 'lucide-react'

export const MESSAGE_SAMPLES = [
  { label: 'Bank KYC alert', text: 'Dear customer your HDFC Bank account will be blocked today. Update KYC immediately at hdfc-kyc-update.xyz/verify to avoid suspension' },
  { label: 'Lottery', text: 'Congratulations! You have won a lucky draw prize of Rs 25,00,000. Pay processing fee Rs 4,999 on UPI to claim your reward now' },
  { label: 'Genuine alert', text: 'SBI: Rs 450 debited from A/c XX3321 on 12 Nov. If not you, call the number on the back of your card' },
]
export const URL_SAMPLES = [
  { label: 'Look-alike login', text: 'https://paytm.secure-login-4k2.top/signin?session=Ab3xK9qP2m' },
  { label: 'Shortener', text: 'http://bit.ly/3xK9pQ' },
  { label: 'Official', text: 'https://www.incometax.gov.in/iec/foportal' },
]
export const DEFAULT_TXN = {
  amount: 2500, payment_method: 'UPI', merchant_category: 'p2p_transfer', device_type: 'android', hour: 14, day_of_week: 2,
  account_balance: 60000, prior_txn_count: 150, txn_count_1h: 0, txn_count_24h: 1, avg_amount_30d: 1800,
  new_device: false, unusual_location: false, new_payee: false, is_foreign: false, ip_risk: 0.1, distance_km: 4,
}

const METHODS = ['UPI', 'NEFT', 'RTGS', 'IMPS', 'ATM', 'POS', 'card']
const MERCHANTS = ['grocery', 'utilities', 'dining', 'travel', 'electronics', 'fashion', 'fuel', 'p2p_transfer', 'gambling_gaming', 'crypto_exchange', 'education', 'healthcare', 'gift_cards']
const DEVICES = ['android', 'ios', 'web', 'pos_terminal', 'atm']

function Samples({ items, onPick }) {
  return (
    <div className="flex flex-wrap items-center gap-2 mt-4">
      <span className="eyebrow mr-1">try</span>
      {items.map((s) => <button key={s.label} type="button" className="chip" onClick={() => onPick(s.text)}>{s.label}</button>)}
    </div>
  )
}

export function MessageForm({ value, onChange }) {
  return (
    <div>
      <label className="eyebrow block mb-2">Paste the suspicious SMS / email / chat</label>
      <textarea value={value} onChange={(e) => onChange(e.target.value)} rows={6} maxLength={4000}
        placeholder="Dear customer, your account will be blocked…" className="ruled w-full bg-transparent border-0 outline-none resize-none font-mono text-[15px] p-0 placeholder:text-muted/60 focus:bg-signal/5 transition-colors" />
      <div className="flex justify-between eyebrow mt-1"><span>{value.length} / 4000</span><span>numbers &amp; card digits are masked before anything is stored</span></div>
      <Samples items={MESSAGE_SAMPLES} onPick={onChange} />
    </div>
  )
}

export function UrlForm({ value, onChange }) {
  return (
    <div>
      <label className="eyebrow block mb-2">Suspicious link</label>
      <input className="field text-lg" value={value} onChange={(e) => onChange(e.target.value)} placeholder="https://…" spellCheck={false} />
      <div className="mt-3 flex items-start gap-2 text-sm text-teal"><Lock size={15} className="mt-0.5 shrink-0" /> Analysed lexically, offline. The link is never opened, crawled or executed.</div>
      <Samples items={URL_SAMPLES} onPick={onChange} />
    </div>
  )
}

function Num({ label, k, v, set, step = 1, min = 0 }) {
  return (
    <label className="block">
      <span className="eyebrow">{label}</span>
      <input type="number" className="field" value={v[k]} min={min} step={step} onChange={(e) => set({ ...v, [k]: e.target.value === '' ? '' : Number(e.target.value) })} />
    </label>
  )
}
function Sel({ label, k, v, set, options }) {
  return (
    <label className="block">
      <span className="eyebrow">{label}</span>
      <select className="field" value={v[k]} onChange={(e) => set({ ...v, [k]: e.target.value })}>{options.map((o) => <option key={o} value={o} className="bg-paper">{o}</option>)}</select>
    </label>
  )
}
function Flag({ label, k, v, set }) {
  const on = v[k]
  return (
    <button type="button" onClick={() => set({ ...v, [k]: !on })} aria-pressed={on}
      className={`flex items-center gap-3 border-[1.5px] px-3 py-2.5 text-left transition-all ${on ? 'border-signal bg-signal/10' : 'border-ink/30 hover:border-ink'}`}>
      <span className={`w-9 h-5 rounded-full border-[1.5px] relative transition-colors ${on ? 'bg-signal border-signal' : 'border-ink/60'}`}>
        <i className={`absolute top-[2px] w-3 h-3 rounded-full transition-all ${on ? 'left-[18px] bg-paper' : 'left-[2px] bg-ink/60'}`} />
      </span>
      <span className="text-sm">{label}</span>
    </button>
  )
}

export function TxnForm({ value, onChange }) {
  const v = value, set = onChange
  return (
    <div>
      <div className="grid sm:grid-cols-2 md:grid-cols-4 gap-x-6 gap-y-5">
        <Num label="Amount (₹)" k="amount" v={v} set={set} min={1} />
        <Sel label="Payment method" k="payment_method" v={v} set={set} options={METHODS} />
        <Sel label="Merchant category" k="merchant_category" v={v} set={set} options={MERCHANTS} />
        <Sel label="Device" k="device_type" v={v} set={set} options={DEVICES} />
        <Num label="Account balance (₹)" k="account_balance" v={v} set={set} />
        <Num label="30-day avg amount (₹)" k="avg_amount_30d" v={v} set={set} />
        <Num label="Txns in last hour" k="txn_count_1h" v={v} set={set} />
        <Num label="Txns in last 24h" k="txn_count_24h" v={v} set={set} />
        <Num label="Prior transactions" k="prior_txn_count" v={v} set={set} />
        <Num label="Distance from home (km)" k="distance_km" v={v} set={set} />
        <label className="block">
          <span className="eyebrow">Hour of day — {String(v.hour).padStart(2, '0')}:00</span>
          <input type="range" min="0" max="23" value={v.hour} onChange={(e) => set({ ...v, hour: Number(e.target.value) })} className="w-full accent-[rgb(var(--signal))] mt-3" />
        </label>
        <label className="block">
          <span className="eyebrow">Network risk score — {Number(v.ip_risk).toFixed(2)}</span>
          <input type="range" min="0" max="1" step="0.01" value={v.ip_risk} onChange={(e) => set({ ...v, ip_risk: Number(e.target.value) })} className="w-full accent-[rgb(var(--signal))] mt-3" />
        </label>
      </div>
      <div className="grid sm:grid-cols-2 md:grid-cols-4 gap-3 mt-7">
        <Flag label="New / unseen device" k="new_device" v={v} set={set} />
        <Flag label="Unusual location" k="unusual_location" v={v} set={set} />
        <Flag label="First-time payee" k="new_payee" v={v} set={set} />
        <Flag label="Foreign location" k="is_foreign" v={v} set={set} />
      </div>
      <p className="eyebrow mt-4 normal-case tracking-wider">Use example or already-anonymised values — never enter real card numbers, PINs or OTPs.</p>
    </div>
  )
}
