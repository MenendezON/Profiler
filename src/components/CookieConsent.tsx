import { useEffect, useState } from 'react'
import { Link } from 'react-router'
import { Cookie } from 'lucide-react'
import { Button } from './ui'

const KEY = 'profiler:consent'
const OPEN_EVENT = 'profiler:open-cookie-settings'

interface Consent { analytics: boolean; at: string; v: 1 }

function readConsent(): Consent | null {
  try {
    const c = JSON.parse(localStorage.getItem(KEY) ?? 'null') as Consent | null
    // Le choix est redemandé au bout de 6 mois.
    if (c && Date.now() - new Date(c.at).getTime() < 182 * 24 * 3600 * 1000) return c
  } catch { /* ignore */ }
  return null
}

let analyticsLoaded = false
function loadAnalytics() {
  if (analyticsLoaded || !import.meta.env.PROD) return
  analyticsLoaded = true
  // Mesure d'audience Vercel Web Analytics : chargée seulement après accord.
  void import('@vercel/analytics').then(({ inject }) => inject({ mode: 'production' }))
}

/** Rouvre le bandeau (lien « Gérer les cookies » du pied de page). */
export const openCookieSettings = () => window.dispatchEvent(new Event(OPEN_EVENT))

export function CookieConsent() {
  const [open, setOpen] = useState(() => readConsent() === null)

  useEffect(() => {
    if (readConsent()?.analytics) loadAnalytics()
    const onOpen = () => setOpen(true)
    window.addEventListener(OPEN_EVENT, onOpen)
    return () => window.removeEventListener(OPEN_EVENT, onOpen)
  }, [])

  function choose(analytics: boolean) {
    const previous = readConsent()
    try { localStorage.setItem(KEY, JSON.stringify({ analytics, at: new Date().toISOString(), v: 1 } satisfies Consent)) } catch { /* ignore */ }
    setOpen(false)
    if (analytics) loadAnalytics()
    else if (previous?.analytics) window.location.reload() // retrait du consentement : on décharge le script
  }

  if (!open) return null
  return (
    <section
      aria-label="Gestion des cookies"
      className="fixed inset-x-0 bottom-0 z-[65] border-t border-slate-200 bg-white p-4 sm:inset-x-auto sm:bottom-4 sm:left-4 sm:max-w-md sm:rounded-lg sm:border"
    >
      <div className="flex items-start gap-3">
        <Cookie className="mt-0.5 size-5 shrink-0 text-slate-700" aria-hidden />
        <div className="text-sm text-slate-700">
          <p className="font-semibold text-slate-900">Vos données, votre choix</p>
          <p className="mt-1">
            Profiler utilise uniquement le stockage nécessaire à votre connexion. Avec votre accord, nous mesurons aussi
            l'audience de façon anonyme (sans cookie publicitaire) pour améliorer le service.{' '}
            <Link to="/privacy#cookies" className="font-medium text-brand-700 underline-offset-2 hover:underline">En savoir plus</Link>
          </p>
        </div>
      </div>
      <div className="mt-4 grid grid-cols-2 gap-2">
        <Button variant="secondary" onClick={() => choose(false)}>Refuser</Button>
        <Button variant="secondary" onClick={() => choose(true)}>Accepter</Button>
      </div>
    </section>
  )
}
