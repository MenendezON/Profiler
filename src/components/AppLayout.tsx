import { Suspense, useState } from 'react'
import { Link, Navigate, NavLink, Outlet, useLocation, useNavigate } from 'react-router'
import { ArrowLeft, BarChart3, Briefcase, CalendarClock, LayoutDashboard, LockKeyhole, LogOut, Menu, Settings, Users, X } from 'lucide-react'
import { AccessRevokedError, signOut, useAuth, useProfile, useRole } from '@/lib/auth'
import { cn } from '@/lib/utils'
import { Button, PageSkeleton, Spinner } from './ui'
import { IdleLogout } from './IdleLogout'

const nav = [
  { to: '/dashboard', label: 'Tableau de bord', icon: LayoutDashboard },
  { to: '/openings', label: "Offres d'emploi", icon: Briefcase },
  { to: '/applications', label: 'Candidatures', icon: Users },
  { to: '/interviews', label: 'Entretiens', icon: CalendarClock },
  { to: '/reports', label: 'Rapports', icon: BarChart3 },
  { to: '/settings', label: 'Paramètres', icon: Settings },
]

export function RequireAuth() {
  const { session, loading } = useAuth()
  const location = useLocation()
  if (loading) {
    return <div className="flex h-full items-center justify-center"><Spinner className="size-6" /></div>
  }
  if (!session) return <Navigate to="/login" replace state={{ from: location.pathname + location.search }} />
  return <ProfileGate />
}

function ProfileGate() {
  const { error } = useProfile()
  if (error instanceof AccessRevokedError) {
    return (
      <div className="flex h-full items-center justify-center p-6">
        <div className="max-w-sm text-center">
          <h1 className="text-xl font-semibold">Accès désactivé</h1>
          <p className="mt-2 text-sm text-slate-600">Un administrateur de votre organisation a désactivé votre compte. Contactez-le si vous pensez qu'il s'agit d'une erreur.</p>
          <button onClick={signOut} className="mt-6 text-sm font-medium text-brand-700 hover:underline">Se déconnecter</button>
        </div>
      </div>
    )
  }
  return <><AppLayout /><IdleLogout /></>
}

function Sidebar({ onNavigate }: { onNavigate?: () => void }) {
  const { data: profile } = useProfile()
  return (
    <div className="flex h-full flex-col">
      <div className="flex h-16 items-center gap-2 px-5 text-lg font-semibold text-white">
        <span className="flex size-8 items-center justify-center rounded-md bg-brand-600 text-sm text-white">P</span>
        Profiler
      </div>
      <nav className="flex-1 space-y-1 px-3 py-2">
        {nav.map(({ to, label, icon: Icon }) => (
          <NavLink
            key={to}
            to={to}
            onClick={onNavigate}
            className={({ isActive }) =>
              cn(
                'flex items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium transition-colors',
                isActive ? 'bg-brand-600 text-white' : 'text-slate-300 hover:bg-white/10 hover:text-white',
              )
            }
          >
            <Icon className="size-4" />
            {label}
          </NavLink>
        ))}
      </nav>
      <div className="border-t border-white/10 p-3">
        <div className="flex items-center gap-3 rounded-lg px-2 py-2">
          <div className="flex size-9 shrink-0 items-center justify-center rounded-full bg-white/10 text-sm font-semibold text-white">
            {(profile?.first_name?.[0] ?? '') + (profile?.last_name?.[0] ?? '') || '?'}
          </div>
          <NavLink to="/settings/profile" onClick={onNavigate} className="min-w-0 flex-1 hover:opacity-80">
            <p className="truncate text-sm font-medium text-white">{profile ? `${profile.first_name} ${profile.last_name}` : '…'}</p>
            <p className="truncate text-xs text-slate-300">{profile?.company?.name}{profile ? ` · ${{ admin: 'Administrateur', recruiter: 'Recruteur', viewer: 'Lecteur' }[profile.role]}` : ''}</p>
          </NavLink>
          <button onClick={signOut} title="Se déconnecter" className="rounded-md p-1.5 text-slate-300 hover:bg-white/10 hover:text-white">
            <LogOut className="size-4" />
            <span className="sr-only">Se déconnecter</span>
          </button>
        </div>
      </div>
    </div>
  )
}

function AppLayout() {
  const [open, setOpen] = useState(false)
  return (
    <div className="flex h-full">
      <aside className="hidden w-64 shrink-0 bg-slate-800 lg:block">
        <Sidebar />
      </aside>

      {open && (
        <div className="fixed inset-0 z-40 lg:hidden">
          <div className="absolute inset-0 bg-slate-900/40" onClick={() => setOpen(false)} />
          <aside className="absolute inset-y-0 left-0 w-64 bg-slate-800">
            <button onClick={() => setOpen(false)} className="absolute right-3 top-4 rounded-md p-1 text-slate-300 hover:bg-white/10">
              <X className="size-5" />
              <span className="sr-only">Fermer le menu</span>
            </button>
            <Sidebar onNavigate={() => setOpen(false)} />
          </aside>
        </div>
      )}

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="flex h-16 items-center bg-slate-800 px-4 text-white lg:hidden">
          <button onClick={() => setOpen(true)} className="rounded-md p-2 text-slate-300 hover:bg-white/10" aria-expanded={open}>
            <Menu className="size-5" />
            <span className="sr-only">Ouvrir le menu</span>
          </button>
          <span className="ml-2 font-semibold">Profiler</span>
        </header>
        <main id="contenu" className="flex-1 overflow-y-auto">
          <div className="mx-auto max-w-6xl px-4 py-8 sm:px-6 lg:px-8">
            <Suspense fallback={<PageSkeleton />}>
              <Outlet />
            </Suspense>
          </div>
        </main>
      </div>
    </div>
  )
}

const ROLE_LABEL = { admin: 'administrateur', recruiter: 'recruteur', viewer: 'lecteur' } as const

/** Accès refusé : on explique pourquoi, qui peut débloquer la situation, et on propose un chemin de retour. */
export function PermissionDenied({ admin, role }: { admin?: boolean; role: keyof typeof ROLE_LABEL }) {
  const navigate = useNavigate()
  return (
    <div className="mx-auto max-w-md py-16 text-center">
      <div className="mx-auto mb-4 flex size-12 items-center justify-center rounded-full bg-slate-100 text-slate-700"><LockKeyhole className="size-5" /></div>
      <h1 className="text-lg font-semibold">Vous n'avez pas accès à cette page</h1>
      <p className="mt-2 text-sm text-slate-600">
        Votre rôle actuel est <strong>{ROLE_LABEL[role]}</strong>.{' '}
        {admin
          ? 'Cette page modifie les réglages de toute l’organisation : elle est réservée aux administrateurs.'
          : 'Le rôle lecteur permet de consulter les offres et les candidatures, mais pas de les créer ni de les modifier.'}
        {' '}Si vous en avez besoin, demandez à un administrateur de changer votre rôle dans Paramètres › Utilisateurs.
      </p>
      <div className="mt-6 flex flex-wrap justify-center gap-2">
        <Button variant="secondary" onClick={() => navigate(-1)}><ArrowLeft className="size-4" />Revenir en arrière</Button>
        <Link to="/dashboard"><Button variant="ghost">Tableau de bord</Button></Link>
      </div>
    </div>
  )
}

/** Route wrapper: shows a friendly message instead of a form the user can't submit. */
export function RequireRole({ edit, admin, children }: { edit?: boolean; admin?: boolean; children: React.ReactNode }) {
  const { canEdit, isAdmin, role } = useRole()
  if (!role) return <PageSkeleton />
  if ((admin && !isAdmin) || (edit && !canEdit)) return <PermissionDenied admin={admin} role={role} />
  return <>{children}</>
}
