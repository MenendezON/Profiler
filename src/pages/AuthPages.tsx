import { useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react'
import { Link, Navigate, useLocation, useNavigate } from 'react-router'
import { Clock, Lock, ShieldCheck } from 'lucide-react'
import { Alert, Button, Field, Input } from '@/components/ui'
import { supabase } from '@/lib/supabase'
import { useAuth } from '@/lib/auth'
import { authError, INVALID_CREDENTIALS } from '@/lib/authErrors'
import { clearLogoutReason, peekLogoutReason } from '@/lib/session'
import { Logo } from '@/components/PublicChrome'

function AuthShell({ title, subtitle, children, footer }: { title: string; subtitle: string; children: ReactNode; footer: ReactNode }) {
  return (
    <div className="flex min-h-full">
      <div className="hidden w-1/2 flex-col justify-between bg-slate-800 p-12 text-white lg:flex">
        <Logo className="text-lg" />
        <div>
          <h2 className="text-3xl font-semibold leading-tight">Recrutez les bonnes personnes, plus vite.</h2>
          <p className="mt-3 max-w-md text-slate-300">
            Publiez vos offres, suivez chaque candidat à chaque étape et réunissez toute votre équipe de recrutement au même endroit.
          </p>
        </div>
        <p className="text-sm text-slate-300"><span className="mb-3 block h-1 w-12 bg-brand-600" />Le suivi des candidatures pour les équipes d'Afrique de l'Ouest et d'ailleurs.</p>
      </div>
      <div className="flex flex-1 flex-col">
        <main id="contenu" className="flex flex-1 items-center justify-center p-6">
          <div className="w-full max-w-sm">
            <Logo className="mb-8 text-lg text-slate-900 lg:hidden" />
            <h1 className="text-2xl font-semibold tracking-tight">{title}</h1>
            <p className="mt-1 text-sm text-slate-500">{subtitle}</p>
            <div className="mt-8">{children}</div>
            <p className="mt-6 text-center text-sm text-slate-500">{footer}</p>
          </div>
        </main>
        <nav aria-label="Liens légaux" className="flex justify-center gap-5 p-4 text-xs text-slate-500">
          <Link to="/privacy" className="hover:text-slate-900 hover:underline">Confidentialité</Link>
          <Link to="/terms" className="hover:text-slate-900 hover:underline">Conditions générales</Link>
        </nav>
      </div>
    </div>
  )
}

export function LoginPage() {
  const { session } = useAuth()
  const navigate = useNavigate()
  const location = useLocation()
  const [error, setError] = useState<string | null>(null)
  const [loading, setLoading] = useState(false)
  const [lockedUntil, setLockedUntil] = useState<number | null>(null)
  const [reason] = useState(peekLogoutReason)
  const from = (location.state as { from?: string } | null)?.from ?? '/dashboard'

  if (session) return <Navigate to={from} replace />

  async function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    const form = new FormData(e.currentTarget)
    const email = String(form.get('email')).trim()
    const password = String(form.get('password'))
    setLoading(true)
    setError(null)

    // 1. Contrôle côté base : 3 essais, puis verrouillage 15 minutes.
    const check = await supabase.rpc('login_attempt', { p_email: email, p_password: password })
    if (check.error && check.error.code !== 'PGRST202') { // PGRST202 : fonction pas encore déployée
      setLoading(false)
      setError(authError(check.error.message))
      return
    }
    const verdict = check.data as { ok: boolean; locked: boolean; retry_after: number } | null
    if (verdict && !verdict.ok) {
      setLoading(false)
      if (verdict.locked) setLockedUntil(Date.now() + verdict.retry_after * 1000)
      else setError(INVALID_CREDENTIALS)
      return
    }

    // 2. Ouverture de la session.
    const { error } = await supabase.auth.signInWithPassword({ email, password })
    setLoading(false)
    if (error) setError(authError(error.message))
    else {
      clearLogoutReason()
      navigate(from, { replace: true })
    }
  }

  return (
    <AuthShell
      title="Connexion"
      subtitle="Bon retour sur Profiler."
      footer={<>Nouveau sur Profiler ? <Link to="/signup" className="font-medium text-brand-700 hover:underline">Créer un compte</Link></>}
    >
      <form onSubmit={onSubmit} className="space-y-4">
        {reason && !error && !lockedUntil && (
          <div role="status" className="flex items-start gap-2 rounded-lg border border-sky-200 bg-sky-50 px-3 py-2 text-sm text-sky-800">
            {reason === 'idle' ? <Clock className="mt-0.5 size-4 shrink-0" /> : <ShieldCheck className="mt-0.5 size-4 shrink-0" />}
            <span>
              {reason === 'idle'
                ? 'Vous avez été déconnecté après 15 minutes d’inactivité.'
                : 'Votre session a expiré.'}{' '}
              Votre saisie en cours a été conservée : reconnectez-vous pour reprendre là où vous en étiez.
            </span>
          </div>
        )}
        {lockedUntil && <LockedNotice until={lockedUntil} onEnd={() => setLockedUntil(null)} />}
        {error && <Alert>{error}</Alert>}
        <Field label="E-mail" htmlFor="email">
          <Input id="email" name="email" type="email" autoComplete="email" required />
        </Field>
        <Field label="Mot de passe" htmlFor="password">
          <Input id="password" name="password" type="password" autoComplete="current-password" required />
        </Field>
        <Button type="submit" loading={loading} disabled={!!lockedUntil} className="w-full">Se connecter</Button>
      </form>
    </AuthShell>
  )
}

/** Compte verrouillé : décompte jusqu'à la fin des 15 minutes. */
function LockedNotice({ until, onEnd }: { until: number; onEnd: () => void }) {
  const [now, setNow] = useState(Date.now())
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 1000)
    return () => clearInterval(t)
  }, [])
  const left = Math.max(0, Math.ceil((until - now) / 1000))
  useEffect(() => { if (left === 0) onEnd() }, [left, onEnd])
  const mm = Math.floor(left / 60)
  const ss = String(left % 60).padStart(2, '0')
  return (
    <div role="alert" className="flex items-start gap-2 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">
      <Lock className="mt-0.5 size-4 shrink-0" aria-hidden />
      <span>
        Compte verrouillé après 3 tentatives incorrectes. Réessayez dans <strong className="tabular-nums">{mm}:{ss}</strong>.
      </span>
    </div>
  )
}

export function SignupPage() {
  const { session } = useAuth()
  const [error, setError] = useState<string | null>(null)
  const [loading, setLoading] = useState(false)
  const [sentTo, setSentTo] = useState<string | null>(null)
  const openedAt = useRef(Date.now())

  if (session) return <Navigate to="/dashboard" replace />

  async function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    const f = new FormData(e.currentTarget)
    const email = String(f.get('email'))
    // Anti-spam : champ piège rempli ou formulaire envoyé en moins de 3 s = robot.
    if (String(f.get('website') ?? '') !== '' || Date.now() - openedAt.current < 3000) {
      setSentTo(email)
      return
    }
    setLoading(true)
    setError(null)
    const { data, error } = await supabase.auth.signUp({
      email,
      password: String(f.get('password')),
      options: {
        emailRedirectTo: `${window.location.origin}/dashboard`,
        data: {
          first_name: String(f.get('first_name')),
          last_name: String(f.get('last_name')),
          company_name: String(f.get('company_name')),
        },
      },
    })
    setLoading(false)
    if (error) setError(authError(error.message))
    else if (!data.session) setSentTo(email) // email confirmation is on
  }

  if (sentTo) {
    return (
      <AuthShell title="Consultez votre boîte mail" subtitle={`Nous avons envoyé un lien de confirmation à ${sentTo}.`} footer={<Link to="/login" className="font-medium text-brand-700 hover:underline">Retour à la connexion</Link>}>
        <p className="text-sm text-slate-600">Ouvrez le lien pour activer votre compte, puis connectez-vous.</p>
      </AuthShell>
    )
  }

  return (
    <AuthShell
      title="Créer votre compte"
      subtitle="Configurez Profiler pour votre organisation."
      footer={<>Vous avez déjà un compte ? <Link to="/login" className="font-medium text-brand-700 hover:underline">Se connecter</Link></>}
    >
      <form onSubmit={onSubmit} className="space-y-4">
        {error && <Alert>{error}</Alert>}
        <div className="grid grid-cols-2 gap-3">
          <Field label="Prénom" htmlFor="first_name">
            <Input id="first_name" name="first_name" autoComplete="given-name" required />
          </Field>
          <Field label="Nom" htmlFor="last_name">
            <Input id="last_name" name="last_name" autoComplete="family-name" required />
          </Field>
        </div>
        <Field label="Organisation" htmlFor="company_name">
          <Input id="company_name" name="company_name" autoComplete="organization" required />
        </Field>
        <Field label="E-mail professionnel" htmlFor="email">
          <Input id="email" name="email" type="email" autoComplete="email" required />
        </Field>
        <Field label="Mot de passe" htmlFor="password" hint="8 caractères minimum.">
          <Input id="password" name="password" type="password" autoComplete="new-password" minLength={8} required />
        </Field>
        <div aria-hidden="true" className="absolute -left-[10000px] h-px w-px overflow-hidden">
          <label htmlFor="website">Site web</label>
          <input id="website" name="website" type="text" tabIndex={-1} autoComplete="off" />
        </div>
        <p className="text-xs text-slate-500">
          En créant un compte, vous acceptez les <Link to="/terms" className="underline">conditions générales</Link> et la{' '}
          <Link to="/privacy" className="underline">politique de confidentialité</Link>.
        </p>
        <Button type="submit" loading={loading} className="w-full">Créer le compte</Button>
      </form>
    </AuthShell>
  )
}
