import type { QueryClient } from '@tanstack/react-query'
import { MapPin, Phone, Video } from 'lucide-react'
import type { Enums } from './database.types'

export type InterviewType = Enums<'interview_type'>
export type InterviewStatus = Enums<'interview_status'>
export type InterviewDecision = Enums<'interview_decision'>

export const INTERVIEW_TYPES: Record<InterviewType, { label: string; icon: typeof MapPin; detailsLabel: string; placeholder: string }> = {
  in_person: { label: 'En présentiel', icon: MapPin, detailsLabel: 'Salle / précisions sur le lieu', placeholder: 'Salle de réunion 2, 1er étage' },
  phone: { label: 'Téléphone', icon: Phone, detailsLabel: 'Numéro à appeler', placeholder: '+221 77 000 00 00' },
  video: { label: 'Visioconférence', icon: Video, detailsLabel: 'Lien de la réunion', placeholder: 'https://teams.microsoft.com/… ou https://meet.google.com/…' },
}

export const DECISIONS: Record<InterviewDecision, { label: string; tone: 'green' | 'amber' | 'red' }> = {
  hire: { label: 'À embaucher', tone: 'green' },
  maybe: { label: 'À revoir', tone: 'amber' },
  no_hire: { label: 'Ne pas embaucher', tone: 'red' },
}

export const STATUS_LABELS: Record<InterviewStatus, string> = {
  scheduled: 'Planifié',
  completed: 'Compte rendu fait',
  cancelled: 'Annulé',
}

export const DURATIONS = [15, 30, 45, 60, 90, 120]

export function invalidateInterviews(qc: QueryClient) {
  // feedback / scheduling can change a candidate's stage, so opening counts refresh too
  for (const key of ['interviews', 'interview-counts', 'application', 'applications', 'dashboard-upcoming', 'stage-counts', 'dashboard-stats',
                     'opening-pipeline', 'opening-candidates', 'talent-pool', 'openings', 'report']) {
    qc.invalidateQueries({ queryKey: [key] })
  }
}

/** ISO → value for <input type="datetime-local"> in the browser's time zone. */
export function toLocalInput(iso: string) {
  const d = new Date(iso)
  const pad = (n: number) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`
}

/** Next full hour tomorrow at 10:00 local — a sensible default slot. */
export function defaultSlot() {
  const d = new Date()
  d.setDate(d.getDate() + 1)
  d.setHours(10, 0, 0, 0)
  return toLocalInput(d.toISOString())
}

export const formatDateTime = (iso: string) =>
  new Date(iso).toLocaleString('fr-FR', { weekday: 'short', day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' })

export const formatTime = (iso: string) => new Date(iso).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' })

export const formatDay = (iso: string) => {
  const d = new Date(iso)
  const today = new Date()
  const tomorrow = new Date()
  tomorrow.setDate(today.getDate() + 1)
  if (d.toDateString() === today.toDateString()) return "Aujourd'hui"
  if (d.toDateString() === tomorrow.toDateString()) return 'Demain'
  return d.toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long' })
}

export interface InviteInfo {
  id: string
  scheduledAt: string
  durationMinutes: number
  type: InterviewType
  candidateName: string
  candidateEmail: string
  openingTitle: string | null
  companyName: string
  venue: string | null // location name + address
  details: string | null // room, phone or link
  interviewerName: string | null
  message: string | null
}

function whereText(i: InviteInfo) {
  if (i.type === 'video') return i.details ? `Visioconférence : ${i.details}` : 'Visioconférence (lien à venir)'
  if (i.type === 'phone') return i.details ? `Appel téléphonique : ${i.details}` : 'Appel téléphonique'
  return [i.venue, i.details].filter(Boolean).join(' — ') || 'En présentiel'
}

export function inviteMailto(i: InviteInfo) {
  const role = i.openingTitle ? ` pour le poste de ${i.openingTitle}` : ''
  const subject = `Invitation à un entretien${i.openingTitle ? ` – ${i.openingTitle}` : ''} – ${i.companyName}`
  const lines = [
    `Bonjour ${i.candidateName},`,
    '',
    `Merci de l'intérêt que vous portez à ${i.companyName}. Nous souhaitons vous inviter à un entretien${role}.`,
    '',
    `Date : ${formatDateTime(i.scheduledAt)} (${i.durationMinutes} min)`,
    `Lieu : ${whereText(i)}`,
    ...(i.interviewerName ? [`Avec : ${i.interviewerName}`] : []),
    ...(i.message ? ['', i.message] : []),
    '',
    'Merci de confirmer votre disponibilité en répondant à cet e-mail.',
    '',
    'Cordialement,',
    i.companyName,
  ]
  return `mailto:${encodeURIComponent(i.candidateEmail)}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(lines.join('\n'))}`
}

export function cancelMailto(i: InviteInfo) {
  const subject = `Entretien annulé${i.openingTitle ? ` – ${i.openingTitle}` : ''} – ${i.companyName}`
  const body = [
    `Bonjour ${i.candidateName},`,
    '',
    `Nous avons le regret de vous informer que l'entretien prévu le ${formatDateTime(i.scheduledAt)} est annulé. Nous reviendrons vers vous si une nouvelle date est fixée.`,
    '',
    'Cordialement,',
    i.companyName,
  ].join('\n')
  return `mailto:${encodeURIComponent(i.candidateEmail)}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`
}

/** iCalendar escaping (RFC 5545 §3.3.11) */
const esc = (s: string) => s.replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\r?\n/g, '\\n')
const icsDate = (d: Date) => d.toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '')

export function buildIcs(i: InviteInfo, method: 'REQUEST' | 'CANCEL' = 'REQUEST') {
  const start = new Date(i.scheduledAt)
  const end = new Date(start.getTime() + i.durationMinutes * 60_000)
  const summary = `Entretien : ${i.candidateName}${i.openingTitle ? ` – ${i.openingTitle}` : ''}`
  const description = [
    `Candidat : ${i.candidateName} <${i.candidateEmail}>`,
    i.openingTitle ? `Poste : ${i.openingTitle}` : null,
    i.interviewerName ? `Intervieweur : ${i.interviewerName}` : null,
    i.message,
  ].filter(Boolean).join('\n')
  return [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//Profiler//Interviews//EN',
    `METHOD:${method === 'CANCEL' ? 'CANCEL' : 'PUBLISH'}`,
    'BEGIN:VEVENT',
    `UID:${i.id}@profiler`,
    `DTSTAMP:${icsDate(new Date())}`,
    `DTSTART:${icsDate(start)}`,
    `DTEND:${icsDate(end)}`,
    `SUMMARY:${esc(summary)}`,
    `LOCATION:${esc(whereText(i))}`,
    `DESCRIPTION:${esc(description)}`,
    ...(i.type === 'video' && i.details?.startsWith('http') ? [`URL:${i.details}`] : []),
    `STATUS:${method === 'CANCEL' ? 'CANCELLED' : 'CONFIRMED'}`,
    'END:VEVENT',
    'END:VCALENDAR',
  ].join('\r\n')
}

export function downloadIcs(i: InviteInfo) {
  const blob = new Blob([buildIcs(i)], { type: 'text/calendar;charset=utf-8' })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = `entretien-${i.candidateName.replace(/\s+/g, '-').toLowerCase()}.ics`
  a.click()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}
