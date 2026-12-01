import { supabase } from './supabase'
import { RESUME_BUCKET } from './applications'

export interface PublicLocation { name: string; city: string; country: string }

export interface PublicOpeningSummary {
  id: string
  title: string
  code: string
  type: string
  remote: boolean
  experience: string
  domain: string
  subdomain: string
  created_at: string
  /** Dernier jour pour postuler (AAAA-MM-JJ), ou null. */
  closes_at: string | null
  department: string | null
  location: PublicLocation | null
}

export interface CareersPage {
  company: { id: string; name: string; slug: string; website: string | null }
  openings: PublicOpeningSummary[]
}

export interface PublicQuestion {
  id: string
  title: string
  type: string
  required: boolean
  options: string[]
}

export interface PublicOpening {
  company: { id: string; name: string; slug: string; website: string | null }
  opening: PublicOpeningSummary & { description: string; skills?: string[]; is_open: boolean }
  questions: PublicQuestion[]
}

export async function fetchCareersPage(slug: string) {
  const { data, error } = await supabase.rpc('get_careers_page', { p_slug: slug })
  if (error) throw new Error(error.message)
  return data as unknown as CareersPage | null
}

export async function fetchPublicOpening(slug: string, openingId: string) {
  const { data, error } = await supabase.rpc('get_public_opening', { p_slug: slug, p_opening_id: openingId })
  if (error) throw new Error(error.message)
  return data as unknown as PublicOpening | null
}

/** Candidate uploads go to <company>/applications/<random>/<kind>.<ext> (insert-only for visitors). */
export async function uploadApplicationFile(companyId: string, folder: string, file: File, kind: 'resume' | 'cover-letter') {
  const ext = file.name.split('.').pop()?.toLowerCase() ?? 'pdf'
  const path = `${companyId}/applications/${folder}/${kind}.${ext}`
  const { error } = await supabase.storage.from(RESUME_BUCKET).upload(path, file, { contentType: file.type || undefined, upsert: false })
  if (error) throw new Error("Nous n'avons pas pu envoyer votre fichier. Vérifiez qu'il s'agit d'un PDF, d'un document Word ou d'une image de moins de 10 Mo, puis réessayez.")
  return path
}

/**
 * Adresse publique du site (ex. https://recrutement.fabrimetal.sn), pour les liens partagés à l'extérieur.
 * À définir dans VITE_PUBLIC_SITE_URL ; à défaut, l'adresse courante du navigateur.
 */
export const publicOrigin = () => ((import.meta.env.VITE_PUBLIC_SITE_URL as string | undefined)?.replace(/\/+$/, '') || window.location.origin)

/** Vrai si le lien ne peut pas être lu par LinkedIn / Facebook (localhost, adresse de réseau local). */
export const isPrivateOrigin = (origin = publicOrigin()) => {
  const host = new URL(origin).hostname
  return host === 'localhost' || host.endsWith('.localhost') || host === '127.0.0.1' || host === '[::1]'
    || /^(10|192\.168|172\.(1[6-9]|2\d|3[01]))\./.test(host) || !host.includes('.')
}

export const careersUrl = (slug: string) => `${publicOrigin()}/careers/${slug}`
export const jobUrl = (slug: string, openingId: string) => `${careersUrl(slug)}/jobs/${openingId}`

/** « 15 décembre 2026 » à partir d'une date AAAA-MM-JJ (sans décalage de fuseau). */
export function longDate(isoDay: string) {
  const [y, m, d] = isoDay.split('-').map(Number)
  return new Date(y, m - 1, d).toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric' })
}

export interface SpontaneousInput {
  slug: string
  companyId: string
  firstName: string
  lastName: string
  email: string
  phone: string
  city: string
  experience: number
  skills: string[]
  domain: string
  subdomain: string
  message: string
  resume: File
  coverLetter: File | null
  website: string
  elapsedMs: number
}

/** Candidature spontanée : rangée automatiquement dans le vivier de l'entreprise. */
export async function submitSpontaneous(i: SpontaneousInput) {
  const folder = crypto.randomUUID()
  const resumePath = await uploadApplicationFile(i.companyId, folder, i.resume, 'resume')
  const coverPath = i.coverLetter ? await uploadApplicationFile(i.companyId, folder, i.coverLetter, 'cover-letter') : undefined
  const { error } = await supabase.rpc('submit_spontaneous_application', {
    p_slug: i.slug,
    p_first_name: i.firstName,
    p_last_name: i.lastName,
    p_email: i.email,
    p_phone: i.phone,
    p_city: i.city,
    p_experience: i.experience,
    p_resume_path: resumePath,
    p_cover_letter_path: coverPath,
    p_skills: i.skills,
    p_domain: i.domain,
    p_subdomain: i.subdomain,
    p_message: i.message || undefined,
    p_website: i.website || undefined,
    p_elapsed_ms: i.elapsedMs,
  })
  if (error) throw new Error(error.message)
}

export const spontaneousUrl = (slug: string) => `/careers/${slug}/candidature-spontanee`
