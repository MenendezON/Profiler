import type { Json } from './database.types'

/** Mirrors private.compute_score() in supabase/migrations/20261129000015_application_scoring.sql */
export interface ScoreQuestion { id: string; title: string; ok: number; knockout: boolean; answered?: boolean }

export type ScoreComponent =
  | { key: 'required_skills' | 'preferred_skills'; weight: number; earned: number; matched: string[]; missing: string[] }
  | { key: 'experience'; weight: number; earned: number; years: number; required: number }
  | { key: 'answers'; weight: number; earned: number; questions: ScoreQuestion[] }
  | { key: 'location'; weight: number; earned: number; city: string; wanted: string[] }
  | { key: 'resume'; weight: number; earned: number; has_resume: boolean }

export interface ScoreDetails {
  score: number | null
  reason?: 'no_opening' | 'no_criteria' | 'missing'
  components?: ScoreComponent[]
  knockout?: string[]
}

export const parseScoreDetails = (j: Json | null | undefined) => (j ?? { score: null }) as unknown as ScoreDetails

export const COMPONENT_LABELS: Record<ScoreComponent['key'], string> = {
  required_skills: 'Compétences requises',
  preferred_skills: 'Compétences souhaitées',
  experience: 'Expérience',
  answers: 'Réponses au questionnaire',
  location: 'Ville',
  resume: 'CV joint',
}

/** Score bands used everywhere (list badge, filters, breakdown). */
export const SCORE_BANDS = [
  { min: 75, label: 'Très proche du profil', short: 'Très proches', tone: 'green' },
  { min: 50, label: 'Assez proche', short: 'Assez proches', tone: 'amber' },
  { min: 0, label: 'Éloigné du profil', short: 'Éloignés', tone: 'red' },
] as const

export const scoreBand = (score: number) => SCORE_BANDS.find((b) => score >= b.min)!

/** Weights, for the explanation shown in the opening form. */
export const SCORE_WEIGHTS = [
  { key: 'required_skills', weight: 35 },
  { key: 'preferred_skills', weight: 15 },
  { key: 'experience', weight: 20 },
  { key: 'answers', weight: 20 },
  { key: 'location', weight: 5 },
  { key: 'resume', weight: 5 },
] as const
