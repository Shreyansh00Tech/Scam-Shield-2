import { useEffect, useState } from 'react'
import { Moon, Sun } from 'lucide-react'
import { api } from '../services/api'

export const PAGES = [
  { id: 'desk', no: 'I', label: 'Case Desk' },
  { id: 'atlas', no: 'II', label: 'Taxonomy Atlas' },
  { id: 'lab', no: 'III', label: 'Model Lab' },
  { id: 'ledger', no: 'IV', label: 'Ledger' },
]

export default function Masthead({ page, setPage, night, setNight }) {
  const [health, setHealth] = useState(null)
  const [slim, setSlim] = useState(false)
  useEffect(() => { api.health().then(setHealth).catch(() => setHealth(false)) }, [])
  useEffect(() => {
    const on = () => setSlim(window.scrollY > 90)
    on()
    window.addEventListener('scroll', on, { passive: true })
    return () => window.removeEventListener('scroll', on)
  }, [])
  const now = new Date()
  const longDate = now.toLocaleDateString('en-IN', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })
  const shortDate = now.toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' })
  const status = health ? 'Models online' : health === false ? 'API offline' : 'Connecting'
  return (
    <header className={`sticky top-0 z-40 transition-[background-color,box-shadow] duration-300 ${slim ? 'bg-paper shadow-[0_12px_24px_-20px_rgb(var(--ink)/.7)]' : 'bg-paper'}`}>
      <div className="max-w-[1400px] mx-auto px-5 md:px-10">
        <div className={`grid transition-[grid-template-rows,opacity] duration-300 ${slim ? 'grid-rows-[0fr] opacity-0' : 'grid-rows-[1fr] opacity-100'}`}>
          <div className="overflow-hidden">
            <div className="pt-4 flex items-center justify-between gap-4 label">
              <span className="hidden sm:inline">{longDate}</span><span className="sm:hidden">{shortDate}</span>
              <span className="hidden md:inline">Vol. I · Digital Fraud Desk</span>
              <span className="flex items-center gap-2 whitespace-nowrap" title={health ? `Best models: ${Object.values(health.best_models).join(', ')}` : undefined}>
                <i className={`w-2 h-2 rounded-full ${health ? 'bg-teal' : health === false ? 'bg-signal' : 'bg-muted'}`} />{status}
              </span>
            </div>
            <div className="dbl-rule mt-3" />
          </div>
        </div>
        <div className={`flex flex-wrap items-center justify-between gap-x-4 transition-[padding] duration-300 ${slim ? 'py-2' : 'py-3 sm:py-4'}`}>
          <button onClick={() => setPage('desk')} className="text-left group shrink-0" aria-label="ScamShield AI, go to the case desk">
            <span className={`display leading-none tracking-tight transition-[font-size] duration-300 ${slim ? 'text-[1.9rem]' : 'text-[2.2rem] md:text-[2.9rem]'}`}>Scam<em className="text-signal">Shield</em></span>
            <span className="typed text-[0.8rem] tracking-[0.2em] align-top ml-1.5">AI</span>
          </button>
          <div className="contents sm:flex sm:items-center sm:gap-2 sm:min-w-0">
            <nav className="order-last w-full sm:w-auto sm:order-none flex items-center justify-between sm:justify-start gap-0.5 md:gap-1 -mx-2.5 sm:mx-0 mt-1 sm:mt-0" aria-label="Sections">
              {PAGES.map((p) => (
                <button key={p.id} onClick={() => setPage(p.id)} aria-current={page === p.id ? 'page' : undefined}
                  className={`relative shrink-0 px-2.5 md:px-3 py-2 group typed text-[11px] md:text-xs uppercase tracking-[0.14em] whitespace-nowrap transition-colors ${page === p.id ? 'text-ink' : 'text-muted hover:text-ink'}`}>
                  <span className="display italic text-signal text-[1.05rem] mr-1 normal-case tracking-normal hidden sm:inline">{p.no}.</span>
                  <span className="md:hidden">{p.label.replace('Case ', '').replace('Taxonomy ', '').replace('Model ', '')}</span><span className="hidden md:inline">{p.label}</span>
                  <i className={`absolute left-2.5 right-2.5 md:left-3 md:right-3 bottom-0.5 h-[2px] bg-signal origin-left transition-transform duration-500 ease-[cubic-bezier(.16,1,.3,1)] ${page === p.id ? 'scale-x-100' : 'scale-x-0 group-hover:scale-x-100'}`} />
                </button>
              ))}
            </nav>
            <button onClick={() => setNight(!night)} className="shrink-0 w-9 h-9 grid place-items-center border border-ink/60 rounded-full hover:bg-ink hover:text-paper transition-colors" aria-label={night ? 'Switch to daylight' : 'Switch to night desk'}>
              {night ? <Sun size={15} /> : <Moon size={15} />}
            </button>
          </div>
        </div>
        <div className="rule" />
      </div>
    </header>
  )
}
