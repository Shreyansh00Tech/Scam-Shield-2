import { useEffect, useState } from 'react'
import Masthead from './components/Masthead'
import Desk from './pages/Desk'
import Atlas from './pages/Atlas'
import Lab from './pages/Lab'
import Ledger from './pages/Ledger'

const VIEWS = { desk: Desk, atlas: Atlas, lab: Lab, ledger: Ledger }
const initial = () => { const h = window.location.hash.replace('#', ''); return VIEWS[h] ? h : 'desk' }
const storedNight = () => { try { return localStorage.getItem('ss-night') === '1' } catch { return false } }

export default function App() {
  const [page, setPageState] = useState(initial)
  const [night, setNight] = useState(storedNight)

  const setPage = (p) => { setPageState(p); window.location.hash = p; window.scrollTo({ top: 0, behavior: 'smooth' }) }

  useEffect(() => {
    document.documentElement.classList.toggle('night', night)
    document.querySelector('meta[name=theme-color]')?.setAttribute('content', night ? '#14110e' : '#efe7d6')
    try { localStorage.setItem('ss-night', night ? '1' : '0') } catch { /* private mode */ }
  }, [night])

  useEffect(() => {
    const onHash = () => { const h = window.location.hash.replace('#', ''); if (VIEWS[h]) setPageState(h) }
    window.addEventListener('hashchange', onHash)
    return () => window.removeEventListener('hashchange', onHash)
  }, [])

  useEffect(() => {
    const move = (e) => { document.documentElement.style.setProperty('--mx', `${e.clientX}px`); document.documentElement.style.setProperty('--my', `${e.clientY}px`) }
    window.addEventListener('pointermove', move)
    return () => window.removeEventListener('pointermove', move)
  }, [])

  const View = VIEWS[page]
  return (
    <>
      <div className="spot" aria-hidden />
      <Masthead page={page} setPage={setPage} night={night} setNight={setNight} />
      <main key={page} className={`page-fade relative z-10 max-w-[1400px] mx-auto px-5 md:px-10 pb-24 ${page === 'desk' ? 'pt-2' : 'pt-14 md:pt-20'}`}>
        <View />
      </main>
      <footer className="relative z-10 max-w-[1400px] mx-auto px-5 md:px-10 pb-12">
        <div className="dbl-rule mb-5" />
        <div className="flex flex-wrap justify-between gap-4 eyebrow normal-case tracking-wider">
          <span>ScamShield AI · B.Tech Machine Learning project</span>
          <span>Advisory decision support — never blocks, reverses or prevents transactions.</span>
        </div>
      </footer>
      <div className="vignette" aria-hidden />
      <div className="grain" aria-hidden />
    </>
  )
}
