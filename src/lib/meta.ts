import { useEffect } from 'react'
import { matchPath } from 'react-router'

export const SITE_NAME = 'Profiler'
export const DEFAULT_DESCRIPTION =
  "Profiler est le logiciel de suivi des candidatures des équipes RH : publiez vos offres, recevez les candidatures, notez-les automatiquement et recrutez plus vite."

export interface PageMeta {
  title: string
  description?: string
  /** Pages de l'application connectée : à ne pas indexer. */
  noindex?: boolean
  image?: string
}

function setMeta(attr: 'name' | 'property', key: string, value: string) {
  let el = document.head.querySelector<HTMLMetaElement>(`meta[${attr}="${key}"]`)
  if (!el) {
    el = document.createElement('meta')
    el.setAttribute(attr, key)
    document.head.appendChild(el)
  }
  el.content = value
}

function setCanonical(href: string) {
  let el = document.head.querySelector<HTMLLinkElement>('link[rel="canonical"]')
  if (!el) {
    el = document.createElement('link')
    el.rel = 'canonical'
    document.head.appendChild(el)
  }
  el.href = href
}

export function applyMeta({ title, description = DEFAULT_DESCRIPTION, noindex, image }: PageMeta) {
  const full = title === SITE_NAME ? title : `${title} · ${SITE_NAME}`
  document.title = full
  const url = window.location.origin + window.location.pathname
  setMeta('name', 'description', description)
  setMeta('name', 'robots', noindex ? 'noindex, nofollow' : 'index, follow')
  setMeta('property', 'og:title', full)
  setMeta('property', 'og:description', description)
  setMeta('property', 'og:url', url)
  setMeta('property', 'og:image', image ?? `${window.location.origin}/og-image.png`)
  setMeta('name', 'twitter:title', full)
  setMeta('name', 'twitter:description', description)
  setCanonical(url)
}

/** Titre et description d'une page dont le contenu dépend de données (offre, page carrières). */
export function usePageMeta(meta: PageMeta | null) {
  const key = meta ? JSON.stringify(meta) : ''
  useEffect(() => {
    if (meta) applyMeta(meta)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key])
}

/** Titres des pages fixes. Les pages publiques à contenu variable posent les leurs avec usePageMeta. */
const ROUTES: Array<[string, PageMeta]> = [
  ['/login', { title: 'Connexion', description: 'Connectez-vous à Profiler pour suivre vos recrutements.' }],
  ['/signup', { title: 'Créer un compte', description: 'Créez gratuitement l’espace recrutement de votre organisation sur Profiler.' }],
  ['/invite/:token', { title: 'Rejoindre une équipe', noindex: true }],
  ['/privacy', { title: 'Politique de confidentialité', description: 'Comment Profiler collecte, utilise et protège les données personnelles des candidats et des utilisateurs.' }],
  ['/terms', { title: "Conditions générales d'utilisation", description: "Les règles d'utilisation du service Profiler." }],
  ['/dashboard', { title: 'Tableau de bord', noindex: true }],
  ['/openings', { title: "Offres d'emploi", noindex: true }],
  ['/openings/new', { title: 'Nouvelle offre', noindex: true }],
  ['/openings/:id/edit', { title: "Modifier l'offre", noindex: true }],
  ['/openings/:id', { title: 'Offre', noindex: true }],
  ['/applications', { title: 'Candidatures', noindex: true }],
  ['/applications/new', { title: 'Ajouter un candidat', noindex: true }],
  ['/interviews', { title: 'Entretiens', noindex: true }],
  ['/reports', { title: 'Rapports', noindex: true }],
  ['/settings', { title: 'Paramètres', noindex: true }],
  ['/settings/*', { title: 'Paramètres', noindex: true }],
]

export function metaForPath(pathname: string): PageMeta | null {
  for (const [pattern, meta] of ROUTES) if (matchPath({ path: pattern, end: true }, pathname)) return meta
  if (pathname.startsWith('/careers/')) return null // posé par la page elle-même
  return { title: 'Page introuvable', noindex: true }
}
