/** Accès en lecture aux fonctions publiques de Supabase (clé publiable uniquement, jamais de clé secrète). */
const URL_ = process.env.VITE_SUPABASE_URL ?? process.env.SUPABASE_URL ?? ''
const KEY = process.env.VITE_SUPABASE_PUBLISHABLE_KEY ?? process.env.SUPABASE_PUBLISHABLE_KEY ?? ''

export async function rpc<T>(fn: string, args: Record<string, unknown> = {}): Promise<T | null> {
  if (!URL_ || !KEY) throw new Error('VITE_SUPABASE_URL / VITE_SUPABASE_PUBLISHABLE_KEY manquants')
  const res = await fetch(`${URL_}/rest/v1/rpc/${fn}`, {
    method: 'POST',
    headers: { apikey: KEY, Authorization: `Bearer ${KEY}`, 'Content-Type': 'application/json' },
    body: JSON.stringify(args),
    signal: AbortSignal.timeout(5000),
  })
  if (!res.ok) return null
  return (await res.json()) as T | null
}

export interface PublicOpening {
  company: { id: string; name: string; slug: string; website: string | null }
  opening: {
    id: string; title: string; code: string; description: string; type: string; remote: boolean
    experience: string; domain: string; subdomain: string; created_at: string
    closes_at: string | null; is_open: boolean
    department: string | null; location: { name: string; city: string; country: string } | null
  }
}

export interface CareersPage {
  company: { name: string; slug: string; website: string | null }
  openings: Array<{ id: string; title: string; type: string; location: { city: string } | null }>
}

export const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
export const SLUG = /^[a-z0-9-]{1,80}$/i

export const escapeHtml = (s: string) =>
  s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;')

export const escapeXml = escapeHtml

export function summarize(text: string, max = 160) {
  const t = text.replace(/\*\*/g, '').replace(/^#{1,3}\s+/gm, '').replace(/\s+/g, ' ').trim()
  return t.length > max ? `${t.slice(0, max - 3).replace(/\s+\S*$/, '')}…` : t
}
