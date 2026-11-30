/**
 * Fin de session : inactivité, expiration, déconnexion volontaire.
 * Le motif est gardé le temps d'afficher le bon message sur la page de connexion.
 */
export type LogoutReason = 'idle' | 'expired'

const REASON_KEY = 'profiler:logout-reason'
export const ACTIVITY_KEY = 'profiler:last-activity'
export const DRAFT_PREFIX = 'profiler:draft:'
/** Évènement diffusé juste avant une déconnexion forcée : les formulaires enregistrent leur brouillon. */
export const SAVE_DRAFTS_EVENT = 'profiler:save-drafts'

export const IDLE_TIMEOUT_MS = 15 * 60 * 1000
export const IDLE_WARNING_MS = 60 * 1000

let voluntary = false
export const markVoluntaryLogout = () => { voluntary = true }
export const consumeVoluntaryLogout = () => {
  const v = voluntary
  voluntary = false
  return v
}

export function setLogoutReason(reason: LogoutReason) {
  try { sessionStorage.setItem(REASON_KEY, reason) } catch { /* stockage indisponible */ }
}

/** Lit le motif sans l'effacer (affichage sur la page de connexion). */
export function peekLogoutReason(): LogoutReason | null {
  try { return sessionStorage.getItem(REASON_KEY) as LogoutReason | null } catch { return null }
}

export function clearLogoutReason() {
  try { sessionStorage.removeItem(REASON_KEY) } catch { /* ignore */ }
}

export function takeLogoutReason(): LogoutReason | null {
  try {
    const r = sessionStorage.getItem(REASON_KEY) as LogoutReason | null
    sessionStorage.removeItem(REASON_KEY)
    return r
  } catch {
    return null
  }
}

export function clearDrafts() {
  try {
    for (const key of Object.keys(sessionStorage)) if (key.startsWith(DRAFT_PREFIX)) sessionStorage.removeItem(key)
  } catch { /* ignore */ }
}

/** Application installée (écran d'accueil, appli mobile) : pas de déconnexion pour inactivité. */
export const isInstalledApp = () =>
  typeof window !== 'undefined' &&
  (window.matchMedia?.('(display-mode: standalone)').matches || (navigator as Navigator & { standalone?: boolean }).standalone === true)
