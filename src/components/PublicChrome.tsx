import type { ReactNode } from 'react'
import { Link } from 'react-router'
import { openCookieSettings } from './CookieConsent'

export function Logo({ className = '' }: { className?: string }) {
  return (
    <span className={`inline-flex items-center gap-2 font-semibold ${className}`}>
      <span className="flex size-8 items-center justify-center rounded-md bg-brand-600 text-sm text-white" aria-hidden>P</span>
      Profiler
    </span>
  )
}

/** Pied de page commun aux pages publiques : liens légaux et réglage des cookies. */
export function PublicFooter({ company }: { company?: string }) {
  return (
    <footer className="border-t border-slate-200 bg-white">
      <div className="mx-auto flex max-w-5xl flex-col gap-3 px-6 py-6 text-sm text-slate-600 sm:flex-row sm:items-center sm:justify-between">
        <p>© {new Date().getFullYear()} {company ?? 'Profiler'}{company ? ' · Recrutement propulsé par Profiler' : ''}</p>
        <nav aria-label="Liens légaux" className="flex flex-wrap gap-x-5 gap-y-2">
          <Link to="/privacy" className="hover:text-slate-900 hover:underline">Confidentialité</Link>
          <Link to="/terms" className="hover:text-slate-900 hover:underline">Conditions générales</Link>
          <button type="button" onClick={openCookieSettings} className="hover:text-slate-900 hover:underline">Gérer les cookies</button>
        </nav>
      </div>
    </footer>
  )
}

export function PublicShell({ children, company }: { children: ReactNode; company?: string }) {
  return (
    <div className="flex min-h-full flex-col bg-slate-50">
      <header className="border-b border-slate-200 bg-white">
        <div className="mx-auto flex h-16 max-w-5xl items-center justify-between px-6">
          <Link to="/" aria-label="Profiler — accueil"><Logo className="text-slate-900" /></Link>
          <Link to="/login" className="text-sm font-medium text-slate-700 hover:text-slate-900">Se connecter</Link>
        </div>
      </header>
      <main id="contenu" className="flex-1">{children}</main>
      <PublicFooter company={company} />
    </div>
  )
}
