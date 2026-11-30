/**
 * Workflow de recrutement — miroir de private.stage_transition_allowed() en base.
 *
 *   Nouveau ──► Présélectionné ──► Entretien ──► Offre ──► EMBAUCHÉ (final)
 *      │              │                │           │
 *      └──────────────┴────────────────┴───────────┴──► REFUSÉ (final, avec motif)
 *      └──────────────┴────────────────┴───────────┴──► Vivier ──► Nouveau (réactivation sur une offre)
 *
 * La base refuse toute autre transition ; l'interface ne propose que celles-ci.
 */
import type { Enums } from './database.types'

export type Stage = Enums<'applicant_stage'>

export const ACTIVE_STAGES: Stage[] = ['new', 'shortlisted', 'interviewed', 'offered']
export const FINAL_STAGES: Stage[] = ['hired', 'rejected']
export const isFinal = (s: Stage) => FINAL_STAGES.includes(s)
export const isActive = (s: Stage) => ACTIVE_STAGES.includes(s)

export const TRANSITIONS: Record<Stage, Stage[]> = {
  new: ['shortlisted', 'interviewed', 'rejected', 'talentpool'],
  shortlisted: ['interviewed', 'rejected', 'talentpool'],
  interviewed: ['offered', 'rejected', 'talentpool'],
  offered: ['hired', 'rejected', 'talentpool'],
  hired: [],
  rejected: [],
  talentpool: ['new'], // uniquement en choisissant une offre (réactivation)
}

export const canMove = (from: Stage, to: Stage) => TRANSITIONS[from].includes(to)

/** Étapes possibles pour toute une sélection (actions groupées). */
export function commonTargets(stages: Stage[]): Stage[] {
  if (!stages.length) return []
  return (['shortlisted', 'interviewed', 'offered', 'hired', 'rejected', 'talentpool'] as Stage[])
    .filter((to) => stages.every((from) => from !== to && canMove(from, to)))
}

export type RejectReason = 'not_retained' | 'interview_failed' | 'offer_declined' | 'withdrawn' | 'position_filled'

export const REASON_LABELS: Record<RejectReason, string> = {
  not_retained: 'Candidature non retenue',
  interview_failed: 'Entretien non concluant',
  offer_declined: 'Offre déclinée par le candidat',
  withdrawn: 'Désistement du candidat',
  position_filled: 'Poste pourvu',
}

export const reasonLabel = (r: string | null | undefined) => (r ? REASON_LABELS[r as RejectReason] ?? r : null)

/** Motif proposé par défaut selon l'étape quittée. */
export function defaultReason(from: Stage): RejectReason {
  return from === 'interviewed' ? 'interview_failed' : from === 'offered' ? 'offer_declined' : 'not_retained'
}

/** Motifs pertinents selon l'étape quittée. */
export function reasonsFor(from: Stage): RejectReason[] {
  const base: RejectReason[] = from === 'interviewed' ? ['interview_failed'] : from === 'offered' ? ['offer_declined'] : ['not_retained']
  return [...base, 'withdrawn', 'position_filled']
}

/** Libellé de l'action qui fait passer d'une étape à l'autre. */
export function actionLabel(from: Stage, to: Stage): string {
  switch (to) {
    case 'shortlisted': return 'Retenir la candidature'
    case 'interviewed': return from === 'new' ? 'Passer directement en entretien' : 'Passer en entretien'
    case 'offered': return 'Entretien concluant : faire une offre'
    case 'hired': return 'Offre acceptée : embaucher'
    case 'rejected': return from === 'offered' ? 'Refus / désistement' : from === 'interviewed' ? 'Entretien non concluant' : 'Ne pas retenir'
    case 'talentpool': return 'Placer au vivier'
    case 'new': return 'Réactiver sur une offre'
    default: return to
  }
}

/** Étapes « atteintes » pour le fil d'avancement. */
export const PIPELINE: Stage[] = ['new', 'shortlisted', 'interviewed', 'offered', 'hired']
