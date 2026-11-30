import { useState, type FormEvent } from 'react'
import { Link, useNavigate, useParams } from 'react-router'
import { useQuery } from '@tanstack/react-query'
import { MailCheck, ShieldAlert } from 'lucide-react'
import { supabase } from '@/lib/supabase'
import { signOut, useAuth } from '@/lib/auth'
import type { Enums } from '@/lib/database.types'
import { Alert, Button, Card, Field, Input, Spinner } from '@/components/ui'
import { ROLE_INFO } from './settings/UsersPage'
import { authError } from '@/lib/authErrors'

interface InvitationInfo {
  email: string
  role: Enums<'user_role'>
  company_name: string
  state: 'pending' | 'accepted' | 'revoked' | 'expired'
}

const STATE_TEXT: Record<Exclude<InvitationInfo['state'], 'pending'>, string> = {
  accepted: 'Cette invitation a déjà été utilisée. Connectez-vous avec le compte créé.',
  revoked: 'Cette invitation a été annulée. Demandez-en une nouvelle à votre administrateur.',
  expired: 'Cette invitation a expiré. Demandez-en une nouvelle à votre administrateur.',
}

function Shell({ children }: { children: React.ReactNode }) {
  return (
    <div className="flex min-h-full items-center justify-center bg-slate-50 p-6">
      <div className="w-full max-w-md">
        <div className="mb-6 flex items-center justify-center gap-2 text-lg font-semibold">
          <span className="flex size-8 items-center justify-center rounded-lg bg-brand-600 text-sm text-white">P</span>Profiler
        </div>
        <Card className="p-6">{children}</Card>
      </div>
    </div>
  )
}

export function AcceptInvitePage() {
  const { token = '' } = useParams()
  const { session } = useAuth()
  const navigate = useNavigate()
  const [error, setError] = useState<string | null>(null)
  const [loading, setLoading] = useState(false)
  const [confirmSent, setConfirmSent] = useState(false)

  const { data, isLoading } = useQuery({
    queryKey: ['invitation', token],
    queryFn: async () => {
      const { data, error } = await supabase.rpc('get_invitation', { p_token: token })
      if (error) throw new Error(error.message)
      return data as unknown as InvitationInfo | null
    },
  })

  async function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    if (!data) return
    const f = new FormData(e.currentTarget)
    setLoading(true)
    setError(null)
    const { data: res, error } = await supabase.auth.signUp({
      email: data.email,
      password: String(f.get('password')),
      options: {
        emailRedirectTo: `${window.location.origin}/dashboard`,
        data: { invite_token: token, first_name: String(f.get('first_name')).trim(), last_name: String(f.get('last_name')).trim() },
      },
    })
    setLoading(false)
    if (error) {
      // the database trigger rejects invalid invitations; Supabase surfaces that as a generic message
      setError(error.message.includes('Database error') ? "Cette invitation n'a pas pu être utilisée. Elle a peut-être expiré ou déjà été acceptée." : authError(error.message))
      return
    }
    if (res.session) navigate('/dashboard', { replace: true })
    else setConfirmSent(true)
  }

  if (isLoading) return <Shell><div className="flex justify-center py-6"><Spinner /></div></Shell>

  if (!data) {
    return (
      <Shell>
        <div className="text-center">
          <ShieldAlert className="mx-auto size-10 text-slate-400" />
          <h1 className="mt-3 text-lg font-semibold">Invitation introuvable</h1>
          <p className="mt-1 text-sm text-slate-500">Vérifiez que vous avez copié le lien en entier.</p>
        </div>
      </Shell>
    )
  }

  if (data.state !== 'pending') {
    return (
      <Shell>
        <div className="text-center">
          <ShieldAlert className="mx-auto size-10 text-slate-400" />
          <h1 className="mt-3 text-lg font-semibold">Invitation — {data.company_name}</h1>
          <p className="mt-1 text-sm text-slate-500">{STATE_TEXT[data.state]}</p>
          <Link to="/login" className="mt-5 inline-block"><Button variant="secondary">Aller à la connexion</Button></Link>
        </div>
      </Shell>
    )
  }

  if (session) {
    return (
      <Shell>
        <h1 className="text-lg font-semibold">Invitation — {data.company_name}</h1>
        <p className="mt-2 text-sm text-slate-600">
          Vous êtes connecté en tant que <strong>{session.user.email}</strong>. Cette invitation est destinée à <strong>{data.email}</strong> — déconnectez-vous d'abord pour l'accepter.
        </p>
        <Button className="mt-5 w-full" variant="secondary" onClick={signOut}>Se déconnecter</Button>
      </Shell>
    )
  }

  if (confirmSent) {
    return (
      <Shell>
        <div className="text-center">
          <MailCheck className="mx-auto size-10 text-emerald-500" />
          <h1 className="mt-3 text-lg font-semibold">Confirmez votre e-mail</h1>
          <p className="mt-1 text-sm text-slate-500">Nous avons envoyé un lien de confirmation à {data.email}. Ouvrez-le, puis connectez-vous.</p>
        </div>
      </Shell>
    )
  }

  return (
    <Shell>
      <h1 className="text-xl font-semibold">Rejoindre {data.company_name}</h1>
      <p className="mt-1 text-sm text-slate-500">
        Vous êtes invité en tant que <strong>{ROLE_INFO[data.role].label.toLowerCase()}</strong> — {ROLE_INFO[data.role].hint.toLowerCase()}.
      </p>
      <form onSubmit={onSubmit} className="mt-6 space-y-4">
        {error && <Alert>{error}</Alert>}
        <Field label="E-mail" htmlFor="email"><Input id="email" value={data.email} readOnly disabled /></Field>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Prénom" htmlFor="first_name"><Input id="first_name" name="first_name" autoComplete="given-name" required /></Field>
          <Field label="Nom" htmlFor="last_name"><Input id="last_name" name="last_name" autoComplete="family-name" required /></Field>
        </div>
        <Field label="Choisissez un mot de passe" htmlFor="password" hint="8 caractères minimum.">
          <Input id="password" name="password" type="password" autoComplete="new-password" minLength={8} required />
        </Field>
        <Button type="submit" className="w-full" loading={loading}>Créer mon compte</Button>
        <p className="text-center text-xs text-slate-500">Vous avez déjà un compte ? <Link to="/login" className="font-medium text-brand-600 hover:underline">Se connecter</Link></p>
      </form>
    </Shell>
  )
}
