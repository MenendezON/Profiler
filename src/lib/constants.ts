import type { Enums } from './database.types'

export const QUESTION_TYPES = [
  { value: 'short_text', label: 'Réponse courte', hasOptions: false },
  { value: 'long_text', label: 'Paragraphe', hasOptions: false },
  { value: 'number', label: 'Nombre', hasOptions: false },
  { value: 'date', label: 'Date', hasOptions: false },
  { value: 'yes_no', label: 'Oui / Non', hasOptions: false },
  { value: 'dropdown', label: 'Liste déroulante (une réponse)', hasOptions: true },
  { value: 'multiple_choice', label: 'Cases à cocher (plusieurs réponses)', hasOptions: true },
  { value: 'file', label: 'Fichier', hasOptions: false },
] as const

export type QuestionType = (typeof QUESTION_TYPES)[number]['value']

export const questionTypeLabel = (t: string) => QUESTION_TYPES.find((q) => q.value === t)?.label ?? t
export const questionHasOptions = (t: string) => QUESTION_TYPES.find((q) => q.value === t)?.hasOptions ?? false

export const EXPERIENCE_LEVELS = ['Stage', 'Débutant', 'Intermédiaire', 'Confirmé', 'Manager', 'Direction']

/** Types de contrat (contrainte openings_type_check en base). */
export const EMPLOYMENT_TYPES = ['CDI', 'CDD', 'Stage', 'Prestation']

export const OPENING_STATUS: Record<Enums<'opening_status'>, { label: string; tone: 'green' | 'blue' | 'slate'; hint: string }> = {
  published: { label: 'Publiée', tone: 'green', hint: 'Visible sur votre page carrières' },
  internal: { label: 'Interne', tone: 'blue', hint: 'Visible uniquement par le personnel' },
  unpublished: { label: 'Brouillon', tone: 'slate', hint: 'Non publiée — invisible pour tous' },
  archived: { label: 'Archivée', tone: 'slate', hint: 'Recrutement clôturé — consultable en interne' },
}

/** Statuts proposés à la création / modification d'une offre (l'archivage se fait à la clôture). */
export const EDITABLE_OPENING_STATUSES = ['published', 'internal', 'unpublished'] as const

export const STAGE_LABELS: Record<Enums<'applicant_stage'>, string> = {
  new: 'Nouveau',
  shortlisted: 'Présélectionné',
  interviewed: 'Entretien',
  offered: 'Offre',
  hired: 'Embauché',
  rejected: 'Refusé',
  talentpool: 'Vivier',
}
