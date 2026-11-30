import { useState, type FormEvent } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Ban, Check, Copy, Mail, RotateCcw, UserPlus, Users, X } from 'lucide-react'
import { supabase } from '@/lib/supabase'
import { cn, formatDate, unwrap } from '@/lib/utils'
import { useProfile, useRole } from '@/lib/auth'
import { Constants, type Enums, type Tables } from '@/lib/database.types'
import { initials } from '@/lib/applications'
import { Alert, Avatar, Badge, Button, Card, Dialog, EmptyState, Field, Input, PageHeader, Select, Spinner } from '@/components/ui'
import { BackTo } from './LocationsPages'

type Role = Enums<'user_role'>
type Invitation = Tables<'invitations'>

export const ROLE_INFO: Record<Role, { label: string; hint: string; tone: 'violet' | 'blue' | 'slate' }> = {
  admin: { label: 'Administrateur', hint: 'Tout, y compris les utilisateurs, les sites et les départements', tone: 'violet' },
  recruiter: { label: 'Recruteur', hint: 'Offres, candidats, entretiens et questionnaires', tone: 'blue' },
  viewer: { label: 'Lecteur', hint: 'Accès en lecture seule', tone: 'slate' },
}

export const inviteUrl = (token: string) => `${window.location.origin}/invite/${token}`

function inviteMailto(inv: Pick<Invitation, 'email' | 'role' | 'token'>, companyName: string, inviter: string) {
  const subject = `Rejoignez ${companyName} sur Profiler`
  const body = [
    'Bonjour,',
    '',
    `${inviter} vous invite à rejoindre ${companyName} sur Profiler en tant que ${ROLE_INFO[inv.role].label.toLowerCase()}.`,
    '',
    'Créez votre compte avec ce lien (valable 14 jours) :',
    inviteUrl(inv.token),
    '',
    'À bientôt !',
  ].join('\n')
  return `mailto:${encodeURIComponent(inv.email)}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`
}

function friendly(message: string) {
  if (message.includes('invitations_one_pending_per_email')) return 'Une invitation est déjà en attente pour cette adresse e-mail.'
  return message
}

export function UsersPage() {
  const qc = useQueryClient()
  const { data: me } = useProfile()
  const { isAdmin } = useRole()
  const [inviting, setInviting] = useState(false)

  const members = useQuery({
    queryKey: ['team'],
    queryFn: async () => unwrap(await supabase.from('profiles').select('*').order('created_at')),
  })

  const invitations = useQuery({
    queryKey: ['invitations'],
    enabled: isAdmin,
    queryFn: async () => unwrap(await supabase.from('invitations').select('*').eq('status', 'pending').order('created_at', { ascending: false })),
  })

  const updateMember = useMutation({
    mutationFn: async ({ id, values }: { id: string; values: { role?: Role; status?: string } }) =>
      unwrap(await supabase.from('profiles').update(values).eq('id', id)),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ['team'] }); qc.invalidateQueries({ queryKey: ['profile'] }) },
  })

  const revoke = useMutation({
    mutationFn: async (id: string) => unwrap(await supabase.from('invitations').update({ status: 'revoked' }).eq('id', id)),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['invitations'] }),
  })

  const err = members.error ?? invitations.error ?? updateMember.error ?? revoke.error
  const company = me?.company?.name ?? ''
  const inviter = me ? `${me.first_name} ${me.last_name}`.trim() : ''

  return (
    <>
      <BackTo to="/settings" label="Paramètres" />
      <PageHeader
        title="Utilisateurs"
        description={isAdmin ? 'Invitez vos collègues et choisissez ce que chacun peut faire.' : 'Les membres de votre organisation.'}
        actions={isAdmin ? <Button onClick={() => setInviting(true)}><UserPlus className="size-4" />Inviter un utilisateur</Button> : undefined}
      />
      {err && <div className="mb-4"><Alert>{err.message}</Alert></div>}

      <Card className="mb-6">
        <div className="border-b border-slate-100 px-5 py-3">
          <h2 className="text-sm font-semibold">Membres de l'équipe</h2>
        </div>
        {members.isLoading ? (
          <div className="p-5"><Spinner /></div>
        ) : (
          <ul className="divide-y divide-slate-100">
            {(members.data ?? []).map((m) => {
              const self = m.id === me?.id
              const inactive = m.status !== 'active'
              return (
                <li key={m.id} className={cn('flex flex-wrap items-center gap-3 px-5 py-3', inactive && 'opacity-60')}>
                  <Avatar text={initials(m.first_name, m.last_name)} />
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-medium text-slate-900">
                      {`${m.first_name} ${m.last_name}`.trim() || m.email}
                      {self && <span className="ml-1.5 text-xs font-normal text-slate-400">(vous)</span>}
                    </p>
                    <p className="truncate text-xs text-slate-500">{m.email} · arrivé(e) le {formatDate(m.created_at)}</p>
                  </div>
                  {inactive && <Badge tone="red">Désactivé</Badge>}
                  {isAdmin ? (
                    <Select
                      aria-label={`Rôle de ${m.email}`}
                      className="h-8 w-36"
                      value={m.role}
                      disabled={updateMember.isPending || inactive}
                      onChange={(e) => {
                        const role = e.target.value as Role
                        if (self && role !== 'admin' && !confirm("Vous allez perdre vos droits d'administrateur, y compris l'accès à cette page. Continuer ?")) return
                        updateMember.mutate({ id: m.id, values: { role } })
                      }}
                    >
                      {Constants.public.Enums.user_role.map((r) => <option key={r} value={r}>{ROLE_INFO[r].label}</option>)}
                    </Select>
                  ) : (
                    <Badge tone={ROLE_INFO[m.role].tone}>{ROLE_INFO[m.role].label}</Badge>
                  )}
                  {isAdmin && !self && (
                    inactive ? (
                      <Button size="sm" variant="secondary" onClick={() => updateMember.mutate({ id: m.id, values: { status: 'active' } })}>
                        <RotateCcw className="size-4" />Réactiver
                      </Button>
                    ) : (
                      <Button
                        size="sm"
                        variant="ghost"
                        className="text-red-600 hover:bg-red-50"
                        onClick={() => confirm(`Désactiver ${m.email} ? La personne perdra immédiatement l'accès à Profiler.`) && updateMember.mutate({ id: m.id, values: { status: 'inactive' } })}
                      >
                        <Ban className="size-4" />Désactiver
                      </Button>
                    )
                  )}
                </li>
              )
            })}
          </ul>
        )}
      </Card>

      {isAdmin && (
        <Card>
          <div className="border-b border-slate-100 px-5 py-3">
            <h2 className="text-sm font-semibold">Invitations en attente</h2>
          </div>
          {invitations.isLoading ? (
            <div className="p-5"><Spinner /></div>
          ) : !invitations.data?.length ? (
            <EmptyState
              icon={<Users className="size-5" />}
              title="Aucune invitation en attente"
              description="Invitez des recruteurs pour partager le travail, ou des lecteurs (managers, direction) qui suivent seulement les candidats."
              action={<Button size="sm" onClick={() => setInviting(true)}><UserPlus className="size-4" />Inviter un utilisateur</Button>}
            />
          ) : (
            <ul className="divide-y divide-slate-100">
              {invitations.data.map((inv) => {
                const expired = new Date(inv.expires_at).getTime() < Date.now()
                return (
                  <li key={inv.id} className="flex flex-wrap items-center gap-3 px-5 py-3">
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-medium">{inv.email}</p>
                      <p className="text-xs text-slate-500">
                        {expired ? <span className="text-red-600">Expirée le {formatDate(inv.expires_at)}</span> : `Expire le ${formatDate(inv.expires_at)}`}
                      </p>
                    </div>
                    <Badge tone={ROLE_INFO[inv.role].tone}>{ROLE_INFO[inv.role].label}</Badge>
                    {!expired && <CopyButton text={inviteUrl(inv.token)} />}
                    {!expired && (
                      <a href={inviteMailto(inv, company, inviter)} className="rounded-md p-1.5 text-slate-500 hover:bg-slate-100 hover:text-slate-900" title="Envoyer l'invitation par e-mail">
                        <Mail className="size-4" />
                      </a>
                    )}
                    <button
                      onClick={() => confirm(`Révoquer l'invitation de ${inv.email} ?`) && revoke.mutate(inv.id)}
                      className="rounded-md p-1.5 text-slate-500 hover:bg-red-50 hover:text-red-600"
                      title={expired ? 'Supprimer' : 'Révoquer'}
                    >
                      <X className="size-4" />
                    </button>
                  </li>
                )
              })}
            </ul>
          )}
        </Card>
      )}

      {inviting && <InviteDialog company={company} inviter={inviter} onClose={() => setInviting(false)} />}
    </>
  )
}

function CopyButton({ text }: { text: string }) {
  const [copied, setCopied] = useState(false)
  return (
    <button
      onClick={() => navigator.clipboard.writeText(text).then(() => { setCopied(true); setTimeout(() => setCopied(false), 1500) })}
      className="rounded-md p-1.5 text-slate-500 hover:bg-slate-100 hover:text-slate-900"
      title="Copier le lien d'invitation"
    >
      {copied ? <Check className="size-4 text-emerald-600" /> : <Copy className="size-4" />}
    </button>
  )
}

function InviteDialog({ company, inviter, onClose }: { company: string; inviter: string; onClose: () => void }) {
  const qc = useQueryClient()
  const [role, setRole] = useState<Role>('recruiter')
  const [created, setCreated] = useState<Invitation | null>(null)

  const invite = useMutation({
    mutationFn: async (email: string) =>
      unwrap(await supabase.from('invitations').insert({ email: email.trim().toLowerCase(), role }).select('*').single()),
    onSuccess: (row) => { qc.invalidateQueries({ queryKey: ['invitations'] }); setCreated(row) },
  })

  if (created) {
    return (
      <Dialog open onClose={onClose} title="Invitation créée" footer={<Button onClick={onClose}>Terminé</Button>}>
        <div className="space-y-4">
          <p className="text-sm text-slate-600">
            Envoyez ce lien à <strong>{created.email}</strong>. La personne créera son mot de passe et rejoindra {company} en tant que{' '}
            <strong>{ROLE_INFO[created.role].label.toLowerCase()}</strong>. Le lien ne sert qu'une fois et expire dans 14 jours.
          </p>
          <div className="flex items-center gap-1 rounded-lg border border-slate-200 bg-slate-50 p-1 pl-3">
            <input readOnly value={inviteUrl(created.token)} className="min-w-0 flex-1 bg-transparent text-sm outline-none" onFocus={(e) => e.currentTarget.select()} aria-label="Lien d'invitation" />
            <CopyButton text={inviteUrl(created.token)} />
          </div>
          <a href={inviteMailto(created, company, inviter)} className="block">
            <Button variant="secondary" className="w-full"><Mail className="size-4" />Envoyer l'invitation par e-mail</Button>
          </a>
        </div>
      </Dialog>
    )
  }

  return (
    <Dialog
      open
      onClose={onClose}
      title="Inviter un utilisateur"
      footer={<><Button variant="secondary" onClick={onClose}>Annuler</Button><Button type="submit" form="invite-user" loading={invite.isPending}>Créer l'invitation</Button></>}
    >
      <form
        id="invite-user"
        onSubmit={(e: FormEvent<HTMLFormElement>) => { e.preventDefault(); invite.mutate(String(new FormData(e.currentTarget).get('email') ?? '')) }}
        className="space-y-4"
      >
        {invite.error && <Alert>{friendly(invite.error.message)}</Alert>}
        <Field label="E-mail professionnel" htmlFor="invite-email">
          <Input id="invite-email" name="email" type="email" required autoFocus placeholder="collegue@entreprise.sn" />
        </Field>
        <fieldset className="space-y-2">
          <legend className="mb-1.5 text-sm font-medium text-slate-700">Rôle</legend>
          {Constants.public.Enums.user_role.map((r) => (
            <label key={r} className="flex cursor-pointer items-start gap-3 rounded-lg border border-slate-200 p-3 has-[:checked]:border-brand-500 has-[:checked]:bg-brand-50">
              <input type="radio" name="role" value={r} checked={role === r} onChange={() => setRole(r)} className="mt-0.5 accent-brand-600" />
              <span>
                <span className="block text-sm font-medium">{ROLE_INFO[r].label}</span>
                <span className="block text-xs text-slate-500">{ROLE_INFO[r].hint}</span>
              </span>
            </label>
          ))}
        </fieldset>
      </form>
    </Dialog>
  )
}
