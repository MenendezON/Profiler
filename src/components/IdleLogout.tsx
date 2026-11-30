import { useEffect, useRef, useState } from 'react'
import { Clock } from 'lucide-react'
import { supabase } from '@/lib/supabase'
import { ACTIVITY_KEY, IDLE_TIMEOUT_MS, IDLE_WARNING_MS, isInstalledApp, SAVE_DRAFTS_EVENT, setLogoutReason } from '@/lib/session'
import { Button } from './ui'

const EVENTS = ['pointerdown', 'pointermove', 'keydown', 'wheel', 'touchstart', 'scroll'] as const

function readLastActivity() {
  try { return Number(localStorage.getItem(ACTIVITY_KEY)) || Date.now() } catch { return Date.now() }
}

/**
 * Déconnecte l'utilisateur après 15 minutes sans activité dans le navigateur.
 * Une minute avant, un avertissement propose de rester connecté. L'activité est
 * partagée entre les onglets ; les brouillons sont enregistrés avant la déconnexion.
 */
export function IdleLogout() {
  const [secondsLeft, setSecondsLeft] = useState<number | null>(null)
  const lastWrite = useRef(0)

  useEffect(() => {
    if (isInstalledApp()) return

    const touch = () => {
      const now = Date.now()
      if (now - lastWrite.current < 5000) return // au plus une écriture toutes les 5 s
      lastWrite.current = now
      try { localStorage.setItem(ACTIVITY_KEY, String(now)) } catch { /* ignore */ }
    }
    lastWrite.current = 0
    touch()
    EVENTS.forEach((e) => window.addEventListener(e, touch, { passive: true }))

    const timer = setInterval(() => {
      const idle = Date.now() - readLastActivity()
      if (idle >= IDLE_TIMEOUT_MS) {
        clearInterval(timer)
        window.dispatchEvent(new Event(SAVE_DRAFTS_EVENT))
        setLogoutReason('idle')
        void supabase.auth.signOut({ scope: 'local' })
      } else if (idle >= IDLE_TIMEOUT_MS - IDLE_WARNING_MS) {
        setSecondsLeft(Math.ceil((IDLE_TIMEOUT_MS - idle) / 1000))
      } else {
        setSecondsLeft(null)
      }
    }, 1000)

    return () => {
      clearInterval(timer)
      EVENTS.forEach((e) => window.removeEventListener(e, touch))
    }
  }, [])

  if (secondsLeft === null) return null

  const stay = () => {
    lastWrite.current = 0
    try { localStorage.setItem(ACTIVITY_KEY, String(Date.now())) } catch { /* ignore */ }
    setSecondsLeft(null)
  }

  return (
    <div className="fixed inset-0 z-[90] flex items-center justify-center bg-slate-900/40 p-4" role="alertdialog" aria-modal="true" aria-labelledby="idle-title" aria-describedby="idle-desc">
      <div className="w-full max-w-sm rounded-lg border border-slate-200 bg-white p-6 text-center">
        <div className="mx-auto mb-3 flex size-11 items-center justify-center rounded-full bg-brand-50 text-brand-700"><Clock className="size-5" /></div>
        <h2 id="idle-title" className="text-base font-semibold">Toujours là ?</h2>
        <p id="idle-desc" className="mt-2 text-sm text-slate-600">
          Par sécurité, vous serez déconnecté dans <strong className="tabular-nums text-slate-900">{secondsLeft} s</strong> faute d'activité.
          Votre saisie en cours sera conservée.
        </p>
        <Button className="mt-5 w-full" onClick={stay} autoFocus>Rester connecté</Button>
      </div>
    </div>
  )
}
