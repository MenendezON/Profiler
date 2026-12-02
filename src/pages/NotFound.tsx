import { useEffect } from 'react'
import { Link, isRouteErrorResponse, useNavigate, useRouteError } from 'react-router'
import { ArrowLeft, Compass, RotateCw, ServerCrash } from 'lucide-react'
import { useAuth } from '@/lib/auth'
import { Logo, PublicFooter } from '@/components/PublicChrome'
import { Button } from '@/components/ui'

function Shell({ code, icon, title, text, children, details }: { code: string; icon: React.ReactNode; title: string; text: string; children: React.ReactNode; details?: string }) {
  return (
    <div className="flex min-h-full flex-col bg-slate-50">
      <header className="flex h-16 items-center px-6"><Link to="/" aria-label="Profiler — accueil"><Logo className="text-slate-900" /></Link></header>
      <main id="contenu" className="flex flex-1 items-center justify-center px-6 py-16">
        <div className="max-w-md text-center">
          <div className="mx-auto mb-6 flex size-14 items-center justify-center rounded-lg bg-slate-800 text-white">{icon}</div>
          <p className="text-sm font-semibold tracking-widest text-brand-700">{code}</p>
          <h1 className="mt-2 text-3xl font-semibold tracking-tight text-slate-900">{title}</h1>
          <p className="mt-3 text-slate-600">{text}</p>
          <div className="mt-8 flex flex-wrap justify-center gap-3">{children}</div>
          {details && (
            <details className="mt-8 text-left text-xs text-slate-500">
              <summary className="cursor-pointer text-center">Détails techniques (à transmettre au support)</summary>
              <pre className="mt-2 max-h-48 overflow-auto whitespace-pre-wrap rounded-lg bg-slate-100 p-3 text-slate-700">{details}</pre>
            </details>
          )}
        </div>
      </main>
      <PublicFooter />
    </div>
  )
}

/** Page 404 personnalisée. */
export function NotFound() {
  const { session } = useAuth()
  const navigate = useNavigate()
  return (
    <Shell
      code="ERREUR 404"
      icon={<Compass className="size-7" />}
      title="Cette page n'existe pas"
      text="Le lien est peut-être incomplet, ou la page a été déplacée. Une offre d'emploi fermée n'est plus accessible."
    >
      <Link to={session ? '/dashboard' : '/login'}><Button>{session ? 'Retour au tableau de bord' : 'Aller à la connexion'}</Button></Link>
      <Button variant="ghost" onClick={() => navigate(-1)}><ArrowLeft className="size-4" />Page précédente</Button>
    </Shell>
  )
}

/** Erreur inattendue pendant l'affichage d'une page (au lieu d'un écran blanc). */
export function RouteError() {
  const error = useRouteError()
  useEffect(() => { console.error('[Profiler] Erreur d’affichage', error) }, [error])
  if (isRouteErrorResponse(error) && error.status === 404) return <NotFound />
  const details = error instanceof Error
    ? `${window.location.pathname}${window.location.search}\n${error.name}: ${error.message}${error.stack ? `\n${error.stack.split('\n').slice(1, 6).join('\n')}` : ''}`
    : isRouteErrorResponse(error) ? `${error.status} ${error.statusText}` : String(error)
  const chunk = error instanceof Error && /dynamically imported module|Importing a module script failed|Failed to fetch/i.test(error.message)
  return (
    <Shell
      code={chunk ? 'MISE À JOUR' : 'ERREUR'}
      icon={<ServerCrash className="size-7" />}
      title={chunk ? 'Une nouvelle version est disponible' : 'Un problème est survenu'}
      text={chunk
        ? "L'application a été mise à jour pendant que vous naviguiez, ou la connexion a été coupée. Rechargez la page pour continuer."
        : "Cette page n'a pas pu s'afficher. Vos données ne sont pas perdues : rechargez la page, et si le problème persiste, contactez votre administrateur."}
      details={details}
    >
      <Button onClick={() => window.location.reload()}><RotateCw className="size-4" />Recharger la page</Button>
      <Link to="/"><Button variant="ghost">Retour à l'accueil</Button></Link>
    </Shell>
  )
}
