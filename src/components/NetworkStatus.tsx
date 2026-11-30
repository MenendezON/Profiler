import { useEffect, useRef, useState, useSyncExternalStore } from 'react'
import { onlineManager, useIsFetching, useIsMutating } from '@tanstack/react-query'
import { Snail, WifiOff, Wifi } from 'lucide-react'

const subscribeOnline = (cb: () => void) => {
  window.addEventListener('online', cb)
  window.addEventListener('offline', cb)
  return () => {
    window.removeEventListener('online', cb)
    window.removeEventListener('offline', cb)
  }
}

export function useOnline() {
  return useSyncExternalStore(subscribeOnline, () => navigator.onLine, () => true)
}

/**
 * Bandeau hors ligne, barre de progression en haut de l'écran et
 * indication « connexion lente » quand une requête dure.
 */
export function NetworkStatus() {
  const online = useOnline()
  const [backOnline, setBackOnline] = useState(false)
  const wasOffline = useRef(false)

  useEffect(() => {
    onlineManager.setOnline(online)
    if (!online) wasOffline.current = true
    else if (wasOffline.current) {
      wasOffline.current = false
      setBackOnline(true)
      const t = setTimeout(() => setBackOnline(false), 3000)
      return () => clearTimeout(t)
    }
  }, [online])

  return (
    <>
      <ProgressBar />
      {!online && (
        <div role="status" className="fixed inset-x-0 top-0 z-[70] flex items-center justify-center gap-2 bg-slate-800 px-4 py-2 text-center text-sm text-white">
          <WifiOff className="size-4 shrink-0" aria-hidden />
          <span>Vous êtes hors ligne. Ce qui est affiché reste consultable ; vos modifications partiront au retour de la connexion.</span>
        </div>
      )}
      {backOnline && (
        <div role="status" className="fixed inset-x-0 top-0 z-[70] flex items-center justify-center gap-2 bg-emerald-700 px-4 py-2 text-sm text-white">
          <Wifi className="size-4" aria-hidden /> Connexion rétablie.
        </div>
      )}
    </>
  )
}

/** Barre fine qui avance tant que des données se chargent ; se complète puis disparaît. */
function ProgressBar() {
  const busy = useIsFetching() + useIsMutating() > 0
  const [progress, setProgress] = useState(0)
  const [visible, setVisible] = useState(false)
  const [elapsed, setElapsed] = useState(0)

  useEffect(() => {
    if (!busy) {
      if (!visible) return
      setProgress(1)
      const t = setTimeout(() => { setVisible(false); setProgress(0); setElapsed(0) }, 300)
      return () => clearTimeout(t)
    }
    // N'apparaît qu'après 150 ms : les réponses rapides ne font pas clignoter l'écran.
    const start = performance.now()
    const show = setTimeout(() => setVisible(true), 150)
    const tick = setInterval(() => {
      const s = (performance.now() - start) / 1000
      setProgress(Math.min(0.92, 1 - Math.exp(-s / 1.6)))
      setElapsed(Math.floor(s))
    }, 200)
    return () => { clearTimeout(show); clearInterval(tick) }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [busy])

  if (!visible) return null
  return (
    <>
      <div className="fixed inset-x-0 top-0 z-[80] h-0.5" role="progressbar" aria-label="Chargement" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(progress * 100)}>
        <div className="h-full bg-brand-600 transition-[width] duration-200 ease-out" style={{ width: `${progress * 100}%` }} />
      </div>
      {busy && elapsed >= 4 && (
        <div role="status" className="fixed bottom-4 left-1/2 z-[60] flex -translate-x-1/2 items-center gap-2 rounded-full border border-slate-200 bg-white px-4 py-2 text-sm text-slate-700">
          <Snail className="size-4 text-slate-600" aria-hidden />
          Connexion lente — chargement en cours ({elapsed} s)
          <span className="ml-1 h-1.5 w-16 overflow-hidden rounded-full bg-slate-200">
            <span className="block h-full bg-brand-600 transition-[width] duration-200" style={{ width: `${progress * 100}%` }} />
          </span>
        </div>
      )}
    </>
  )
}
