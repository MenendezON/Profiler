import { useState, type FormEvent } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { CalendarPlus, CheckCircle2, Mail } from 'lucide-react'
import { supabase } from '@/lib/supabase'
import { unwrap, cn } from '@/lib/utils'
import { useProfile } from '@/lib/auth'
import { Constants, type Tables } from '@/lib/database.types'
import { canMove } from '@/lib/workflow'
import { STAGE_LABELS } from '@/lib/constants'
import type { Stage } from '@/lib/applications'
import {
  DECISIONS, DURATIONS, INTERVIEW_TYPES, defaultSlot, downloadIcs, formatDateTime, invalidateInterviews,
  toLocalInput, type InterviewDecision, type InterviewType, type InviteInfo,
} from '@/lib/interviews'
import { Alert, Button, Checkbox, Dialog, Field, Input, Select, Spinner, Stars, Textarea } from '@/components/ui'
import { SendEmailDialog } from '@/components/SendEmailDialog'
import { interviewVars } from '@/lib/emailTemplates'

export type InterviewRow = Tables<'interview_list'>

export interface CandidateContext {
  applicationId: string
  stage: Stage
  firstName: string
  lastName: string
  candidateName: string
  candidateEmail: string
  openingTitle: string | null
}

export function inviteFromRow(r: InterviewRow, companyName: string): InviteInfo {
  return {
    id: r.id!,
    scheduledAt: r.scheduled_at!,
    durationMinutes: r.duration_minutes ?? 60,
    type: r.type ?? 'in_person',
    candidateName: r.full_name ?? '',
    candidateEmail: r.email ?? '',
    openingTitle: r.opening_title,
    companyName,
    venue: r.location_name ? [r.location_name, r.location_address, r.location_city].filter(Boolean).join(', ') : null,
    details: r.meeting_details,
    interviewerName: r.interviewer_name,
    message: r.message,
  }
}

function useSchedulingOptions() {
  return useQuery({
    queryKey: ['interview-options'],
    queryFn: async () => {
      const [locations, people] = await Promise.all([
        supabase.from('locations').select('id, name, address, city').order('name').then(unwrap),
        supabase.from('profiles').select('id, first_name, last_name, email').eq('status', 'active').order('first_name').then(unwrap),
      ])
      return { locations, people }
    },
  })
}

// ================================================================ schedule / reschedule

export function ScheduleInterviewDialog({ candidate, interview, onClose }: {
  candidate: CandidateContext
  interview?: InterviewRow
  onClose: () => void
}) {
  const qc = useQueryClient()
  const { data: profile } = useProfile()
  const options = useSchedulingOptions()
  const [type, setType] = useState<InterviewType>(interview?.type ?? 'in_person')
  const [saved, setSaved] = useState<InviteInfo | null>(null)
  const [emailing, setEmailing] = useState(false)
  const isEdit = !!interview
  const canAdvance = !isEdit && (candidate.stage === 'new' || candidate.stage === 'shortlisted')

  const save = useMutation({
    mutationFn: async (f: FormData) => {
      const s = (k: string) => String(f.get(k) ?? '').trim()
      const when = new Date(s('scheduled_at'))
      if (Number.isNaN(when.getTime())) throw new Error('Choisissez une date et une heure.')
      const values = {
        scheduled_at: when.toISOString(),
        duration_minutes: Number(s('duration_minutes')),
        type,
        location_id: type === 'in_person' ? s('location_id') || null : null,
        meeting_details: s('meeting_details') || null,
        interviewer_id: s('interviewer_id') || null,
        message: s('message') || null,
      }
      const row = isEdit
        ? unwrap(await supabase.from('interviews').update({ ...values, status: 'scheduled', cancel_reason: null }).eq('id', interview!.id!).select('id').single())
        : unwrap(await supabase.from('interviews').insert({ ...values, application_id: candidate.applicationId }).select('id').single())
      if (canAdvance && f.get('advance') === 'on') {
        unwrap(await supabase.from('opening_applicants').update({ stage: 'interviewed' }).eq('id', candidate.applicationId))
      }
      const loc = options.data?.locations.find((l) => l.id === values.location_id)
      const who = options.data?.people.find((p) => p.id === values.interviewer_id)
      return {
        id: row.id,
        scheduledAt: values.scheduled_at,
        durationMinutes: values.duration_minutes,
        type,
        candidateName: candidate.candidateName,
        candidateEmail: candidate.candidateEmail,
        openingTitle: candidate.openingTitle,
        companyName: profile?.company?.name ?? '',
        venue: loc ? [loc.name, loc.address, loc.city].filter(Boolean).join(', ') : null,
        details: values.meeting_details,
        interviewerName: who ? `${who.first_name} ${who.last_name}`.trim() : null,
        message: values.message,
      } satisfies InviteInfo
    },
    onSuccess: (info) => { invalidateInterviews(qc); setSaved(info) },
  })

  function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    save.mutate(new FormData(e.currentTarget))
  }

  if (saved && emailing) {
    return (
      <SendEmailDialog
        title="Envoyer l'invitation"
        kind="interview_invitation"
        recipient={{ applicationId: candidate.applicationId, firstName: candidate.firstName, lastName: candidate.lastName, email: candidate.candidateEmail, jobTitle: candidate.openingTitle }}
        extraVars={(lang) => interviewVars(saved, lang)}
        onClose={onClose}
      />
    )
  }

  if (saved) {
    return (
      <Dialog open onClose={onClose} title={isEdit ? 'Entretien modifié' : 'Entretien planifié'} footer={<Button onClick={onClose}>Terminé</Button>}>
        <div className="space-y-4 text-center">
          <CheckCircle2 className="mx-auto size-10 text-emerald-500" />
          <p className="text-sm text-slate-600">
            <strong>{saved.candidateName}</strong> · {formatDateTime(saved.scheduledAt)}
          </p>
          <p className="text-sm text-slate-500">Prévenez le candidat et ajoutez l'entretien à votre agenda :</p>
          <div className="flex flex-col gap-2 sm:flex-row sm:justify-center">
            <Button variant="secondary" onClick={() => setEmailing(true)}><Mail className="size-4" />Écrire au candidat</Button>
            <Button variant="secondary" onClick={() => downloadIcs(saved)}><CalendarPlus className="size-4" />Ajouter à l'agenda (.ics)</Button>
          </div>
        </div>
      </Dialog>
    )
  }

  // Wait for venues/interviewers: uncontrolled <select> defaults only apply to options present on first render.
  if (options.isLoading || !profile) {
    return (
      <Dialog open size="lg" onClose={onClose} title={isEdit ? "Replanifier l'entretien" : 'Planifier un entretien'}>
        <div className="flex justify-center py-10"><Spinner /></div>
      </Dialog>
    )
  }

  const { locations = [], people = [] } = options.data ?? {}
  const meta = INTERVIEW_TYPES[type]

  return (
    <Dialog
      open
      size="lg"
      onClose={onClose}
      title={isEdit ? `Replanifier l'entretien — ${candidate.candidateName}` : `Planifier un entretien — ${candidate.candidateName}`}
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>Annuler</Button>
          <Button type="submit" form="schedule-interview" loading={save.isPending}>{isEdit ? 'Enregistrer' : 'Planifier'}</Button>
        </>
      }
    >
      <form id="schedule-interview" onSubmit={onSubmit} className="space-y-4">
        {(save.error || options.error) && <Alert>{(save.error ?? options.error)!.message}</Alert>}
        <div className="grid gap-4 sm:grid-cols-[1fr_9rem]">
          <Field label="Date et heure" htmlFor="scheduled_at">
            <Input
              id="scheduled_at"
              name="scheduled_at"
              type="datetime-local"
              required
              defaultValue={interview?.scheduled_at ? toLocalInput(interview.scheduled_at) : defaultSlot()}
            />
          </Field>
          <Field label="Durée" htmlFor="duration_minutes">
            <Select id="duration_minutes" name="duration_minutes" defaultValue={String(interview?.duration_minutes ?? 60)}>
              {DURATIONS.map((d) => <option key={d} value={d}>{d} min</option>)}
            </Select>
          </Field>
        </div>

        <fieldset>
          <legend className="mb-1.5 text-sm font-medium text-slate-700">Type d'entretien</legend>
          <div className="grid grid-cols-3 gap-2">
            {Constants.public.Enums.interview_type.map((t) => {
              const Icon = INTERVIEW_TYPES[t].icon
              return (
                <button
                  key={t}
                  type="button"
                  onClick={() => setType(t)}
                  aria-pressed={type === t}
                  className={cn(
                    'flex items-center justify-center gap-2 rounded-lg border px-3 py-2 text-sm font-medium',
                    type === t ? 'border-brand-500 bg-brand-50 text-brand-700' : 'border-slate-200 text-slate-600 hover:bg-slate-50',
                  )}
                >
                  <Icon className="size-4" />{INTERVIEW_TYPES[t].label}
                </button>
              )
            })}
          </div>
        </fieldset>

        {type === 'in_person' && (
          <Field label="Lieu" htmlFor="location_id">
            <Select id="location_id" name="location_id" defaultValue={interview?.location_id ?? locations[0]?.id ?? ''}>
              <option value="">— Aucun site enregistré —</option>
              {locations.map((l) => <option key={l.id} value={l.id}>{l.name} ({l.city})</option>)}
            </Select>
          </Field>
        )}
        <Field label={meta.detailsLabel} htmlFor="meeting_details">
          <Input
            id="meeting_details"
            name="meeting_details"
            key={type}
            type={type === 'video' ? 'url' : 'text'}
            defaultValue={interview?.type === type ? interview.meeting_details ?? '' : ''}
            placeholder={meta.placeholder}
          />
        </Field>

        <Field label="Intervieweur" htmlFor="interviewer_id">
          <Select id="interviewer_id" name="interviewer_id" defaultValue={interview?.interviewer_id ?? profile?.id ?? ''}>
            <option value="">— Non attribué —</option>
            {people.map((p) => <option key={p.id} value={p.id}>{`${p.first_name} ${p.last_name}`.trim() || p.email}</option>)}
          </Select>
        </Field>

        <Field label="Message pour le candidat (facultatif)" htmlFor="message" hint="Ajouté à l'e-mail d'invitation.">
          <Textarea id="message" name="message" rows={3} defaultValue={interview?.message ?? ''} placeholder="Merci d'apporter une copie de votre pièce d'identité et de vos diplômes." />
        </Field>

        {canAdvance && (
          <Checkbox name="advance" defaultChecked label={<>Passer le candidat à l'étape <strong>{STAGE_LABELS.interviewed}</strong></>} />
        )}
      </form>
    </Dialog>
  )
}

// ================================================================ feedback

const NEXT_STAGE: Partial<Record<InterviewDecision, Stage>> = { hire: 'offered', no_hire: 'rejected' }

export function FeedbackDialog({ interview, onClose }: { interview: InterviewRow; onClose: () => void }) {
  const qc = useQueryClient()
  const [decision, setDecision] = useState<InterviewDecision | null>(interview.decision)
  const [rating, setRating] = useState(interview.rating ?? 0)
  // Seulement si le workflow l'autorise depuis l'étape actuelle (ex. pas d'offre sans être passé en entretien)
  const proposed = decision ? NEXT_STAGE[decision] : undefined
  const next = proposed && interview.stage && canMove(interview.stage, proposed) ? proposed : undefined

  const save = useMutation({
    mutationFn: async (f: FormData) => {
      if (!decision) throw new Error('Choisissez une recommandation.')
      unwrap(
        await supabase
          .from('interviews')
          .update({ status: 'completed', decision, rating, feedback: String(f.get('feedback') ?? '').trim() || null, feedback_at: new Date().toISOString() })
          .eq('id', interview.id!),
      )
      if (next && f.get('move') === 'on') {
        unwrap(await supabase.from('opening_applicants').update({ stage: next }).eq('id', interview.application_id!))
      }
    },
    onSuccess: () => { invalidateInterviews(qc); onClose() },
  })

  return (
    <Dialog
      open
      size="lg"
      onClose={onClose}
      title={`Compte rendu d'entretien — ${interview.full_name}`}
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>Annuler</Button>
          <Button type="submit" form="interview-feedback" loading={save.isPending}>Enregistrer le compte rendu</Button>
        </>
      }
    >
      <form id="interview-feedback" onSubmit={(e) => { e.preventDefault(); save.mutate(new FormData(e.currentTarget)) }} className="space-y-4">
        {save.error && <Alert>{save.error.message}</Alert>}
        <p className="text-sm text-slate-500">{formatDateTime(interview.scheduled_at!)}{interview.opening_title ? ` · ${interview.opening_title}` : ''}</p>
        <fieldset>
          <legend className="mb-1.5 text-sm font-medium text-slate-700">Recommandation</legend>
          <div className="grid grid-cols-3 gap-2">
            {Constants.public.Enums.interview_decision.map((d) => (
              <button
                key={d}
                type="button"
                onClick={() => setDecision(d)}
                aria-pressed={decision === d}
                className={cn(
                  'rounded-lg border px-3 py-2 text-sm font-medium',
                  decision === d
                    ? d === 'hire' ? 'border-emerald-500 bg-emerald-50 text-emerald-700'
                      : d === 'no_hire' ? 'border-red-500 bg-red-50 text-red-700'
                      : 'border-amber-500 bg-amber-50 text-amber-700'
                    : 'border-slate-200 text-slate-600 hover:bg-slate-50',
                )}
              >
                {DECISIONS[d].label}
              </button>
            ))}
          </div>
        </fieldset>
        <div>
          <p className="mb-1.5 text-sm font-medium text-slate-700">Note</p>
          <Stars value={rating} onChange={setRating} size="md" />
        </div>
        <Field label="Remarques" htmlFor="feedback">
          <Textarea id="feedback" name="feedback" rows={5} defaultValue={interview.feedback ?? ''} placeholder="Points forts, réserves, prétentions salariales, disponibilité…" required />
        </Field>
        {next && (
          <Checkbox key={next} name="move" defaultChecked label={<>Passer le candidat à l'étape <strong>{STAGE_LABELS[next]}</strong></>} />
        )}
      </form>
    </Dialog>
  )
}

// ================================================================ cancel

export function CancelInterviewDialog({ interview, onClose }: { interview: InterviewRow; onClose: () => void }) {
  const qc = useQueryClient()
  const { data: profile } = useProfile()
  const [done, setDone] = useState(false)
  const [emailing, setEmailing] = useState(false)

  const cancel = useMutation({
    mutationFn: async (reason: string) =>
      unwrap(await supabase.from('interviews').update({ status: 'cancelled', cancel_reason: reason || null }).eq('id', interview.id!)),
    onSuccess: () => { invalidateInterviews(qc); setDone(true) },
  })

  if (done && emailing) {
    const info = inviteFromRow(interview, profile?.company?.name ?? '')
    return (
      <SendEmailDialog
        title="Prévenir le candidat"
        kind="interview_cancellation"
        recipient={{ applicationId: interview.application_id!, firstName: interview.first_name ?? '', lastName: interview.last_name ?? '', email: interview.email ?? '', jobTitle: interview.opening_title }}
        extraVars={(lang) => interviewVars(info, lang)}
        onClose={onClose}
      />
    )
  }

  if (done) {
    return (
      <Dialog open onClose={onClose} title="Entretien annulé" footer={<Button onClick={onClose}>Terminé</Button>}>
        <div className="space-y-3 text-center">
          <p className="text-sm text-slate-600">Prévenez {interview.full_name} :</p>
          <Button variant="secondary" onClick={() => setEmailing(true)}><Mail className="size-4" />Écrire au candidat</Button>
        </div>
      </Dialog>
    )
  }

  return (
    <Dialog
      open
      onClose={onClose}
      title="Annuler l'entretien ?"
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>Conserver</Button>
          <Button variant="danger" type="submit" form="cancel-interview" loading={cancel.isPending}>Annuler l'entretien</Button>
        </>
      }
    >
      <form
        id="cancel-interview"
        onSubmit={(e) => { e.preventDefault(); cancel.mutate(String(new FormData(e.currentTarget).get('reason') ?? '').trim()) }}
        className="space-y-3"
      >
        {cancel.error && <Alert>{cancel.error.message}</Alert>}
        <p className="text-sm text-slate-600">{interview.full_name} · {formatDateTime(interview.scheduled_at!)}</p>
        <Field label="Motif (facultatif, interne)" htmlFor="reason">
          <Input id="reason" name="reason" placeholder="Candidat indisponible, poste suspendu…" />
        </Field>
      </form>
    </Dialog>
  )
}
