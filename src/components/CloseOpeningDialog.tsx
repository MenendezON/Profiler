import { useEffect, useMemo, useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Archive, Check, Copy, FolderOpen, Mail, PartyPopper, Users } from 'lucide-react'
import { supabase } from '@/lib/supabase'
import { unwrap } from '@/lib/utils'
import { useProfile } from '@/lib/auth'
import { STAGE_LABELS } from '@/lib/constants'
import { invalidateApplications } from '@/lib/applications'
import { isActive, type Stage } from '@/lib/workflow'
import { logEmailPrepared, renderTemplate, type EmailTemplate } from '@/lib/emailTemplates'
import type { Tables } from '@/lib/database.types'
import { Alert, Badge, Button, Checkbox, Dialog, Field, Input, Select, Textarea } from './ui'
import { ScoreBadge } from './Score'
import { notify } from './Toaster'
import { cn } from '@/lib/utils'

type AppRow = Tables<'applications'>
type Choice = 'pool' | 'reject'

/** Profil à garder : retenu (présélection ou plus loin) ou bien noté. Jamais un candidat déjà embauché ailleurs. */
function suggested(r: AppRow): Choice {
  if (r.already_hired) return 'reject'
  const retained = r.stage === 'shortlisted' || r.stage === 'interviewed' || r.stage === 'offered'
  const wellRated = (r.rating ?? 0) >= 4 || (!r.knockout && (r.score ?? 0) >= 70)
  return retained || wellRated ? 'pool' : 'reject'
}

const reachedInterview = (r: AppRow, interviewed: Set<string>) =>
  r.stage === 'interviewed' || r.stage === 'offered' || r.previous_stage === 'interviewed' || r.previous_stage === 'offered' || interviewed.has(r.id!)

/**
 * Clôture du recrutement d'une offre :
 *  1. les candidats encore en cours vont au vivier ou sont refusés (motif « poste pourvu »),
 *  2. l'offre est archivée (facultatif),
 *  3. e-mails groupés : aux candidats refusés, et (facultatif) à tous ceux qui ont passé un entretien.
 */
export function CloseOpeningDialog({ opening, candidates, onClose }: {
  opening: { id: string; title: string; positions: number }
  candidates: AppRow[]
  onClose: () => void
}) {
  const qc = useQueryClient()
  const remaining = useMemo(() => candidates.filter((c) => isActive(c.stage as Stage)), [candidates])
  const hired = candidates.filter((c) => c.stage === 'hired')
  const [choices, setChoices] = useState<Record<string, Choice>>(() => Object.fromEntries(remaining.map((r) => [r.id!, suggested(r)])))
  const [archive, setArchive] = useState(true)

  // Entretiens passés (hors annulés) : pour retrouver « ceux qui ont atteint l'étape entretien »
  const interviews = useQuery({
    queryKey: ['opening-interviews', opening.id],
    queryFn: async () => new Set(unwrap(await supabase.from('interview_list').select('application_id, status').eq('opening_id', opening.id))
      .filter((i) => i.status !== 'cancelled').map((i) => i.application_id!)),
  })

  const close = useMutation({
    mutationFn: async () => {
      const pool = remaining.filter((r) => choices[r.id!] === 'pool').map((r) => r.id!)
      const reject = remaining.filter((r) => choices[r.id!] === 'reject').map((r) => r.id!)
      const { data, error } = await supabase.rpc('close_opening', { p_opening: opening.id, p_to_pool: pool, p_to_reject: reject, p_archive: archive })
      if (error) throw new Error(error.message)
      return data as unknown as { pool: number; rejected: number; archived: boolean }
    },
    onSuccess: (r) => {
      invalidateApplications(qc)
      qc.invalidateQueries({ queryKey: ['openings'] })
      qc.invalidateQueries({ queryKey: ['opening-status-counts'] })
      notify({ tone: 'celebrate', title: 'Recrutement clôturé', description: `${r.pool} au vivier, ${r.rejected} refusé(s)${r.archived ? ', offre archivée' : ''}.` })
    },
  })

  const set = (id: string, c: Choice) => setChoices((prev) => ({ ...prev, [id]: c }))
  const setAll = (c: Choice) => setChoices(Object.fromEntries(remaining.map((r) => [r.id!, r.already_hired && c === 'pool' ? 'reject' : c])))
  const nPool = remaining.filter((r) => choices[r.id!] === 'pool').length

  if (close.isSuccess) {
    const rejected = remaining.filter((r) => choices[r.id!] === 'reject' || r.already_hired)
    const interviewedSet = interviews.data ?? new Set<string>()
    const met = candidates.filter((c) => c.stage !== 'hired' && reachedInterview(c, interviewedSet))
    return (
      <Dialog open size="lg" onClose={onClose} title="Recrutement clôturé" footer={<Button onClick={onClose}>Terminé</Button>}>
        <div className="space-y-5">
          <div className="flex items-start gap-3 rounded-lg bg-emerald-50 p-4 text-sm text-emerald-900">
            <PartyPopper className="mt-0.5 size-5 shrink-0" aria-hidden />
            <p>
              <strong>{opening.title}</strong> : {hired.length} embauché(s), {close.data.pool} candidat(s) gardé(s) au vivier,
              {' '}{close.data.rejected} refusé(s){close.data.archived ? ' ; l’offre est archivée (consultable en interne).' : '.'}
            </p>
          </div>
          <p className="text-sm text-slate-700">Étape suivante, facultative : prévenir les candidats. Vos e-mails s’ouvrent dans votre messagerie, adresses en copie cachée.</p>
          {!!rejected.length && (
            <BulkEmail title="Informer les candidats non retenus" recipients={rejected} jobTitle={opening.title} kind="rejection" />
          )}
          {!!met.length && (
            <BulkEmail title={`Écrire à tous ceux qui ont passé un entretien (${met.length})`} recipients={met} jobTitle={opening.title} kind="rejection" optional />
          )}
        </div>
      </Dialog>
    )
  }

  return (
    <Dialog
      open
      size="lg"
      onClose={onClose}
      title={`Clôturer le recrutement — ${opening.title}`}
      footer={<>
        <Button variant="secondary" onClick={onClose}>Annuler</Button>
        <Button loading={close.isPending} onClick={() => close.mutate()}><Check className="size-4" />Clôturer</Button>
      </>}
    >
      <div className="space-y-4">
        {close.error && <Alert>{close.error.message}</Alert>}
        <p className="text-sm text-slate-700">
          <strong>{hired.length}</strong> embauché(s) sur {opening.positions} poste(s).{' '}
          {remaining.length
            ? <>Il reste <strong>{remaining.length}</strong> candidat(s) en cours. Pour chacun, choisissez : le garder au <strong>vivier</strong> pour de futurs postes, ou le <strong>refuser</strong> (motif « poste pourvu »).</>
            : 'Aucun candidat n’est encore en cours.'}
        </p>

        {!!remaining.length && (
          <>
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-600">
              <span>Pré-rempli : vivier pour les profils retenus (présélection et au-delà) ou bien notés (4★ ou note ≥ 70).</span>
              <span className="flex gap-2">
                <Button size="sm" variant="ghost" onClick={() => setAll('pool')}>Tout au vivier</Button>
                <Button size="sm" variant="ghost" onClick={() => setAll('reject')}>Tout refuser</Button>
              </span>
            </div>
            <ul className="max-h-[45vh] divide-y divide-slate-100 overflow-y-auto rounded-lg border border-slate-200">
              {remaining.map((r) => (
                <li key={r.id} className="flex flex-wrap items-center gap-3 px-3 py-2.5">
                  <div className="min-w-0 flex-1">
                    <p className="flex items-center gap-2 text-sm font-medium text-slate-900">
                      <span className="truncate">{r.full_name}</span>
                      {r.already_hired && <Badge tone="green">Déjà embauché</Badge>}
                    </p>
                    <p className="text-xs text-slate-600">{STAGE_LABELS[r.stage as Stage]}{r.rating ? ` · ${r.rating}★` : ''}</p>
                  </div>
                  <ScoreBadge score={r.score} knockout={r.knockout} />
                  <div className="inline-flex overflow-hidden rounded-lg border border-slate-300 text-xs font-medium" role="radiogroup" aria-label={`Décision pour ${r.full_name}`}>
                    {(['pool', 'reject'] as const).map((c) => (
                      <button
                        key={c}
                        type="button"
                        role="radio"
                        aria-checked={choices[r.id!] === c}
                        disabled={c === 'pool' && !!r.already_hired}
                        onClick={() => set(r.id!, c)}
                        className={cn('px-3 py-1.5 disabled:cursor-not-allowed disabled:opacity-40',
                          choices[r.id!] === c ? (c === 'pool' ? 'bg-slate-800 text-white' : 'bg-red-700 text-white') : 'bg-white text-slate-700 hover:bg-slate-50')}
                      >
                        {c === 'pool' ? <><FolderOpen className="mr-1 inline size-3.5" />Vivier</> : 'Refuser'}
                      </button>
                    ))}
                  </div>
                </li>
              ))}
            </ul>
            <p className="text-xs text-slate-600"><Users className="mr-1 inline size-3.5" />{nPool} au vivier, {remaining.length - nPool} refusé(s).</p>
          </>
        )}

        <div className="rounded-lg border border-slate-200 p-3">
          <Checkbox checked={archive} onChange={(e) => setArchive(e.target.checked)} label={<span className="inline-flex items-center gap-1.5"><Archive className="size-4" />Archiver l’offre</span>} />
          <p className="ml-6 mt-1 text-xs text-slate-600">Elle disparaît du site carrières et des listes en cours, mais reste consultable en interne (onglet « Archivées ») et dans les rapports.</p>
        </div>
      </div>
    </Dialog>
  )
}

/** E-mail groupé : modèle, texte modifiable, adresses en copie cachée (par lots de 40). */
function BulkEmail({ title, recipients, jobTitle, kind, optional }: {
  title: string
  recipients: AppRow[]
  jobTitle: string
  kind: EmailTemplate['kind']
  optional?: boolean
}) {
  const { data: me } = useProfile()
  const [open, setOpen] = useState(!optional)
  const [templateId, setTemplateId] = useState('')
  const [subject, setSubject] = useState('')
  const [body, setBody] = useState('')
  const [copied, setCopied] = useState<'emails' | 'text' | null>(null)

  const templates = useQuery({
    queryKey: ['email-templates'],
    queryFn: async () => unwrap(await supabase.from('email_templates').select('*').order('kind').order('name')),
  })
  const fr = (templates.data ?? []).filter((t) => t.language === 'fr')

  const vars = useMemo(() => ({
    candidate_first_name: 'Madame, Monsieur', // message commun : formule neutre
    candidate_name: 'Madame, Monsieur',
    job_title: jobTitle,
    company_name: me?.company?.name ?? '',
    sender_name: me ? `${me.first_name} ${me.last_name}`.trim() : '',
  }), [jobTitle, me])

  function apply(t: EmailTemplate | undefined) {
    setTemplateId(t?.id ?? '')
    setSubject(t ? renderTemplate(t.subject, vars) : '')
    setBody(t ? renderTemplate(t.body, vars) : '')
  }
  useEffect(() => {
    if (templates.data && !templateId) apply(fr.find((t) => t.kind === kind) ?? fr[0])
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [templates.data, me])

  const emails = [...new Set(recipients.map((r) => r.email!).filter(Boolean))]
  const batches: string[][] = []
  for (let i = 0; i < emails.length; i += 40) batches.push(emails.slice(i, i + 40))

  function send(batch: string[]) {
    const name = fr.find((t) => t.id === templateId)?.name ?? 'Personnalisé'
    recipients.filter((r) => batch.includes(r.email!)).forEach((r) => logEmailPrepared(r.id!, name, subject))
    window.location.href = `mailto:?bcc=${encodeURIComponent(batch.join(','))}&subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`
  }
  function copy(what: 'emails' | 'text') {
    navigator.clipboard.writeText(what === 'emails' ? emails.join(', ') : `${subject}\n\n${body}`).then(() => {
      setCopied(what)
      setTimeout(() => setCopied(null), 1500)
    })
  }

  return (
    <section className="rounded-lg border border-slate-200">
      <button type="button" onClick={() => setOpen((v) => !v)} className="flex w-full items-center justify-between gap-2 px-4 py-3 text-left" aria-expanded={open}>
        <span className="flex items-center gap-2 text-sm font-semibold text-slate-900"><Mail className="size-4" />{title}</span>
        <span className="text-xs text-slate-600">{emails.length} destinataire(s){optional ? ' · facultatif' : ''}</span>
      </button>
      {open && (
        <div className="space-y-3 border-t border-slate-100 p-4">
          <Field label="Modèle" htmlFor={`tpl-${title}`}>
            <Select id={`tpl-${title}`} value={templateId} onChange={(e) => apply(fr.find((t) => t.id === e.target.value))}>
              {fr.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
            </Select>
          </Field>
          <Field label="Objet" htmlFor={`subj-${title}`}><Input id={`subj-${title}`} value={subject} onChange={(e) => setSubject(e.target.value)} /></Field>
          <Field label="Message (identique pour tous)" htmlFor={`body-${title}`}>
            <Textarea id={`body-${title}`} rows={8} value={body} onChange={(e) => setBody(e.target.value)} />
          </Field>
          <div className="flex flex-wrap gap-2">
            {batches.map((b, i) => (
              <Button key={i} size="sm" disabled={!subject.trim() || !body.trim()} onClick={() => send(b)}>
                <Mail className="size-4" />Ouvrir dans la messagerie{batches.length > 1 ? ` (lot ${i + 1}/${batches.length})` : ''}
              </Button>
            ))}
            <Button size="sm" variant="secondary" onClick={() => copy('emails')}>{copied === 'emails' ? <Check className="size-4" /> : <Copy className="size-4" />}Copier les adresses</Button>
            <Button size="sm" variant="ghost" onClick={() => copy('text')}>{copied === 'text' ? <Check className="size-4" /> : <Copy className="size-4" />}Copier le message</Button>
          </div>
        </div>
      )}
    </section>
  )
}
