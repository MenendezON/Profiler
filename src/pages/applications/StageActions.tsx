import { useState } from 'react'
import { ArrowRight, Ban, CalendarPlus, Check, FolderOpen, Lock, Mail, PartyPopper, RotateCcw } from 'lucide-react'
import { STAGE_LABELS } from '@/lib/constants'
import { STAGE_TONES } from '@/lib/applications'
import {
  actionLabel, defaultReason, isFinal, PIPELINE, reasonLabel, reasonsFor, REASON_LABELS, TRANSITIONS,
  type RejectReason, type Stage,
} from '@/lib/workflow'
import { Badge, Button, Checkbox, Dialog } from '@/components/ui'
import { cn } from '@/lib/utils'

interface AppLike {
  id: string
  stage: Stage
  stage_reason: string | null
  previous_stage: Stage | null
  opening: { id: string; title: string } | null
}

/**
 * Étape d'une candidature : où elle en est, et seulement les actions que le workflow autorise.
 * Embauché et Refusé sont des statuts finaux (un administrateur peut corriger une erreur).
 */
export function StageActions({ app, canEdit, isAdmin, busy, onMove, onReopen, onSchedule, onEmail, onReactivate }: {
  app: AppLike
  canEdit: boolean
  isAdmin: boolean
  busy: boolean
  onMove: (stage: Stage, reason?: RejectReason) => void
  onReopen: () => void
  onSchedule: () => void
  onEmail: (kind: 'rejection' | 'offer') => void
  onReactivate: () => void
}) {
  const [confirm, setConfirm] = useState<'hired' | 'rejected' | null>(null)
  const reached = app.stage === 'rejected' || app.stage === 'talentpool' ? app.previous_stage : app.stage
  const reachedIndex = reached ? PIPELINE.indexOf(reached) : -1
  const targets = TRANSITIONS[app.stage].filter((s) => s !== 'new')

  return (
    <div>
      <div className="mb-2 flex flex-wrap items-center gap-2">
        <p className="text-xs font-medium uppercase tracking-wide text-slate-500">Étape</p>
        <Badge tone={STAGE_TONES[app.stage]}>{STAGE_LABELS[app.stage]}</Badge>
        {app.stage === 'rejected' && app.stage_reason && <span className="text-xs text-slate-600">— {reasonLabel(app.stage_reason)}</span>}
      </div>

      {/* fil d'avancement */}
      <ol className="mb-3 flex items-center gap-1" aria-label="Avancement de la candidature">
        {PIPELINE.map((s, i) => {
          const current = s === app.stage
          return (
            <li key={s} className="flex min-w-0 flex-1 flex-col gap-1">
              <span className={cn('h-1.5 rounded-full', current ? 'bg-brand-600' : i <= reachedIndex ? 'bg-slate-700' : 'bg-slate-200')} />
              <span className={cn('truncate text-[11px]', current ? 'font-semibold text-slate-900' : 'text-slate-600')}>{STAGE_LABELS[s]}</span>
            </li>
          )
        })}
      </ol>

      {isFinal(app.stage) ? (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-slate-50 px-3 py-2 text-sm text-slate-700">
          <span className="inline-flex items-center gap-1.5">
            <Lock className="size-4 shrink-0" aria-hidden />
            Statut final{app.stage === 'hired' ? ' : la candidature ne peut plus changer d’étape ni être déplacée.' : ' pour cette offre.'}
          </span>
          <span className="flex gap-2">
            {canEdit && app.stage === 'rejected' && <Button size="sm" variant="secondary" onClick={() => onEmail('rejection')}><Mail className="size-4" />E-mail de refus</Button>}
            {isAdmin && (
              <Button size="sm" variant="ghost" disabled={busy} onClick={() => window.confirm(app.stage === 'hired' ? "Annuler l'embauche ? La candidature revient à l'étape « Offre »." : 'Rouvrir cette candidature ? Elle revient à son étape précédente.') && onReopen()}>
                <RotateCcw className="size-4" />{app.stage === 'hired' ? 'Annuler l’embauche' : 'Rouvrir'}
              </Button>
            )}
          </span>
        </div>
      ) : app.stage === 'talentpool' ? (
        canEdit && <Button size="sm" variant="secondary" onClick={onReactivate}><ArrowRight className="size-4" />Réactiver sur une offre</Button>
      ) : canEdit ? (
        <div className="flex flex-wrap gap-2">
          {targets.map((to) => {
            const Icon = to === 'rejected' ? Ban : to === 'talentpool' ? FolderOpen : to === 'hired' ? Check : to === 'interviewed' ? CalendarPlus : ArrowRight
            const primary = to === targets[0]
            return (
              <Button
                key={to}
                size="sm"
                variant={primary ? 'primary' : to === 'rejected' ? 'ghost' : 'secondary'}
                className={to === 'rejected' ? 'text-red-700 hover:bg-red-50' : undefined}
                disabled={busy}
                onClick={() => {
                  if (to === 'hired' || to === 'rejected') setConfirm(to)
                  else if (to === 'interviewed') onSchedule()
                  else onMove(to)
                }}
              >
                <Icon className="size-4" />{actionLabel(app.stage, to)}
              </Button>
            )
          })}
        </div>
      ) : null}

      {confirm === 'hired' && (
        <Dialog
          open
          onClose={() => setConfirm(null)}
          title="Confirmer l'embauche"
          footer={<><Button variant="secondary" onClick={() => setConfirm(null)}>Annuler</Button><Button onClick={() => { setConfirm(null); onMove('hired') }}><PartyPopper className="size-4" />Confirmer l'embauche</Button></>}
        >
          <p className="text-sm text-slate-700">
            Le candidat a accepté l'offre{app.opening ? <> pour <strong>{app.opening.title}</strong></> : ''}. « Embauché » est un <strong>statut final</strong> :
            la candidature ne pourra plus être déplacée ni mise au vivier.
          </p>
        </Dialog>
      )}
      {confirm === 'rejected' && (
        <RejectDialog from={app.stage} onClose={() => setConfirm(null)} onConfirm={(reason, email) => { setConfirm(null); onMove('rejected', reason); if (email) onEmail('rejection') }} />
      )}
    </div>
  )
}

function RejectDialog({ from, onClose, onConfirm }: { from: Stage; onClose: () => void; onConfirm: (reason: RejectReason, email: boolean) => void }) {
  const [reason, setReason] = useState<RejectReason>(defaultReason(from))
  const [email, setEmail] = useState(true)
  return (
    <Dialog
      open
      onClose={onClose}
      title="Clore cette candidature"
      footer={<><Button variant="secondary" onClick={onClose}>Annuler</Button><Button variant="danger" onClick={() => onConfirm(reason, email)}>Passer à « Refusé »</Button></>}
    >
      <fieldset className="space-y-2">
        <legend className="mb-2 text-sm text-slate-700">Motif (visible uniquement par votre équipe) :</legend>
        {reasonsFor(from).map((r) => (
          <label key={r} className="flex cursor-pointer items-center gap-3 rounded-lg border border-slate-200 p-3 text-sm has-[:checked]:border-brand-500 has-[:checked]:bg-brand-50">
            <input type="radio" name="reason" value={r} checked={reason === r} onChange={() => setReason(r)} className="accent-brand-600" />
            {REASON_LABELS[r]}
          </label>
        ))}
      </fieldset>
      <p className="mt-3 text-xs text-slate-600">« Refusé » est un statut final pour cette offre. Pour garder le profil en vue de futurs postes, utilisez plutôt « Placer au vivier ».</p>
      <div className="mt-3"><Checkbox checked={email} onChange={(e) => setEmail(e.target.checked)} label="Écrire ensuite au candidat (modèle de refus)" /></div>
    </Dialog>
  )
}
