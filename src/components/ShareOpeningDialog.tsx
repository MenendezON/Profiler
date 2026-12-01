import { useMemo, useState } from 'react'
import { AlertTriangle, Check, ClipboardCheck, Copy, Mail, MessageCircle, Send, Share2 } from 'lucide-react'
import { isPrivateOrigin, jobUrl, longDate } from '@/lib/careers'
import { Button, Dialog, Field, Textarea } from './ui'
import { cn } from '@/lib/utils'

/** Réseaux proposés. `key` devient ?utm_source=… et sert à attribuer la source des candidatures. */
type Network = 'linkedin' | 'facebook' | 'whatsapp' | 'x' | 'telegram' | 'email'

const NETWORKS: { key: Network; label: string; accent: string; hint: string }[] = [
  { key: 'linkedin', label: 'LinkedIn', accent: 'border-l-[#0A66C2]', hint: 'Votre profil ou la page entreprise' },
  { key: 'facebook', label: 'Facebook', accent: 'border-l-[#1877F2]', hint: 'Page, groupe ou profil' },
  { key: 'whatsapp', label: 'WhatsApp', accent: 'border-l-[#25D366]', hint: 'Contacts, groupes, statut' },
  { key: 'x', label: 'X (Twitter)', accent: 'border-l-slate-900', hint: 'Publication courte' },
  { key: 'telegram', label: 'Telegram', accent: 'border-l-[#229ED9]', hint: 'Canaux et groupes' },
  { key: 'email', label: 'E-mail', accent: 'border-l-slate-400', hint: 'Votre messagerie' },
]

export interface ShareableOpening {
  id: string
  title: string
  type: string | null
  remote: boolean
  closes_at: string | null
  location?: { city: string | null } | null
}

const withSource = (url: string, source: Network) => `${url}?utm_source=${source}&utm_medium=social&utm_campaign=offre`

function defaultMessage(o: ShareableOpening, company: string) {
  const where = [o.location?.city, o.remote ? 'télétravail possible' : null].filter(Boolean).join(' · ')
  return [
    `📢 ${company} recrute : ${o.title}${o.type ? ` (${o.type})` : ''}`,
    where ? `📍 ${where}` : null,
    o.closes_at ? `🗓️ Candidatures jusqu’au ${longDate(o.closes_at)}` : null,
    '',
    'Postulez en ligne en quelques minutes 👇',
  ].filter((l): l is string => typeof l === 'string').join('\n')
}

/**
 * Copie synchrone : doit avoir lieu AVANT window.open, sinon la page perd le focus
 * et le presse-papiers refuse l'écriture (cas LinkedIn / Facebook). Marche aussi hors HTTPS.
 */
function copySync(text: string): boolean {
  const ta = document.createElement('textarea')
  ta.value = text
  ta.setAttribute('readonly', '')
  ta.style.cssText = 'position:fixed;top:0;left:0;opacity:0;pointer-events:none'
  const host = document.activeElement?.closest('[role="dialog"]') ?? document.body
  host.appendChild(ta)
  ta.select()
  let ok = false
  try { ok = document.execCommand('copy') } catch { ok = false }
  ta.remove()
  if (!ok) navigator.clipboard?.writeText(text).catch(() => {})
  return ok
}

const HASHTAGS = '#emploi #recrutement #Sénégal'

/**
 * Partage d'une offre publiée sur les réseaux sociaux.
 * Chaque bouton ouvre la fenêtre de partage du réseau avec un lien suivi (?utm_source=…),
 * pour savoir ensuite d'où viennent les candidatures.
 */
export function ShareOpeningDialog({ opening, company, open, onClose, justPublished }: {
  opening: ShareableOpening
  company: { name: string; slug: string }
  open: boolean
  onClose: () => void
  justPublished?: boolean
}) {
  const base = jobUrl(company.slug, opening.id)
  const [message, setMessage] = useState(() => defaultMessage(opening, company.name))
  const [tags, setTags] = useState(HASHTAGS)
  const [copied, setCopied] = useState<'text' | 'link' | null>(null)
  const [shared, setShared] = useState<Set<Network>>(new Set())
  const [pasteHint, setPasteHint] = useState<{ network: string; ok: boolean } | null>(null)
  const localLink = isPrivateOrigin()
  const body = useMemo(() => [message.trim(), tags.trim()].filter(Boolean).join('\n\n'), [message, tags])

  const shareUrl = (n: Network) => {
    const url = withSource(base, n)
    const e = encodeURIComponent
    switch (n) {
      case 'linkedin': return `https://www.linkedin.com/sharing/share-offsite/?url=${e(url)}`
      case 'facebook': return `https://www.facebook.com/sharer/sharer.php?u=${e(url)}`
      case 'whatsapp': return `https://wa.me/?text=${e(`${body}\n${url}`)}`
      case 'x': return `https://twitter.com/intent/tweet?text=${e(body)}&url=${e(url)}`
      case 'telegram': return `https://t.me/share/url?url=${e(url)}&text=${e(body)}`
      case 'email': return `mailto:?subject=${e(`Offre d'emploi : ${opening.title} – ${company.name}`)}&body=${e(`${body}\n\n${url}`)}`
    }
  }

  const copy = (what: 'text' | 'link', value: string) => {
    copySync(value)
    setCopied(what)
    setTimeout(() => setCopied(null), 1500)
  }

  const go = (n: Network) => {
    // LinkedIn et Facebook n'acceptent plus de texte pré-rempli : on copie message + lien pour qu'il suffise de coller.
    if (n === 'linkedin' || n === 'facebook') {
      const ok = copySync(`${body}\n\n${withSource(base, n)}`)
      setPasteHint({ network: n === 'linkedin' ? 'LinkedIn' : 'Facebook', ok })
    } else setPasteHint(null)
    if (n === 'email') window.location.href = shareUrl(n)
    else window.open(shareUrl(n), '_blank', 'noopener,noreferrer,width=640,height=680')
    setShared((s) => new Set(s).add(n))
  }

  const nativeShare = typeof navigator !== 'undefined' && 'share' in navigator
  return (
    <Dialog open={open} onClose={onClose} size="lg" title={justPublished ? 'Offre publiée : partagez-la sur vos réseaux' : 'Partager l’offre sur les réseaux sociaux'}
      footer={<>
        {nativeShare && (
          <Button variant="secondary" onClick={() => navigator.share({ title: opening.title, text: body, url: base }).catch(() => {})}>
            <Share2 className="size-4" />Autres applications
          </Button>
        )}
        <Button variant={shared.size ? 'primary' : 'ghost'} onClick={onClose}>{shared.size ? 'Terminé' : 'Plus tard'}</Button>
      </>}
    >
      <div className="space-y-4">
        {localLink && (
          <div className="flex items-start gap-2 rounded-lg bg-amber-50 px-3 py-2 text-xs text-amber-900">
            <AlertTriangle className="mt-0.5 size-4 shrink-0" />
            <span>
              Le lien de l’offre est une adresse locale (<strong>{new URL(base).host}</strong>) : LinkedIn et Facebook ne peuvent pas l’ouvrir,
              la publication restera vide. Partagez depuis le site en ligne, ou renseignez son adresse dans <code>VITE_PUBLIC_SITE_URL</code>.
            </span>
          </div>
        )}
        <Field label="Message" htmlFor="share-message" hint="Modifiable : il accompagne le lien sur chaque réseau.">
          <Textarea id="share-message" rows={6} value={message} onChange={(e) => setMessage(e.target.value)} />
        </Field>
        <Field label="Hashtags" htmlFor="share-tags">
          <input id="share-tags" value={tags} onChange={(e) => setTags(e.target.value)}
            className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-brand-500 focus:outline-none focus:ring-2 focus:ring-brand-500/20" />
        </Field>

        <div>
          <p className="mb-2 text-sm font-medium text-slate-700">Publier sur</p>
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
            {NETWORKS.map((n) => (
              <button key={n.key} type="button" onClick={() => go(n.key)}
                className={cn('flex items-center justify-between gap-2 rounded-lg border border-l-4 border-slate-200 bg-white px-3 py-2.5 text-left hover:bg-slate-50', n.accent)}>
                <span className="min-w-0">
                  <span className="block text-sm font-semibold text-slate-900">{n.label}</span>
                  <span className="block truncate text-xs text-slate-500">{n.hint}</span>
                </span>
                {shared.has(n.key)
                  ? <Check className="size-4 shrink-0 text-emerald-600" aria-label="Partagé" />
                  : n.key === 'email' ? <Mail className="size-4 shrink-0 text-slate-400" />
                  : n.key === 'whatsapp' ? <MessageCircle className="size-4 shrink-0 text-slate-400" />
                  : <Send className="size-4 shrink-0 text-slate-400" />}
              </button>
            ))}
          </div>
          {pasteHint ? (
            <div role="status" className={cn('mt-2 flex items-start gap-2 rounded-lg px-3 py-2 text-xs',
              pasteHint.ok ? 'bg-emerald-50 text-emerald-900' : 'bg-amber-50 text-amber-900')}>
              {pasteHint.ok ? <ClipboardCheck className="mt-0.5 size-4 shrink-0" /> : <AlertTriangle className="mt-0.5 size-4 shrink-0" />}
              <span>{pasteHint.ok
                ? <>Message et lien copiés. Dans la fenêtre {pasteHint.network}, cliquez dans la zone de texte puis collez (Ctrl+V, ou appui long › Coller sur mobile).</>
                : <>La copie automatique a été bloquée par le navigateur : utilisez « Copier le message et le lien » ci-dessous, puis collez dans {pasteHint.network}.</>}</span>
            </div>
          ) : (
            <p className="mt-2 text-xs text-slate-500">
              LinkedIn et Facebook n’acceptent que le lien : le message et le lien sont copiés automatiquement, il suffit de les coller (Ctrl+V) dans la publication.
            </p>
          )}
        </div>

        <div className="flex flex-wrap gap-2 border-t border-slate-100 pt-4">
          <Button size="sm" variant="secondary" onClick={() => copy('text', `${body}\n\n${base}`)}>
            {copied === 'text' ? <Check className="size-4 text-emerald-600" /> : <Copy className="size-4" />}Copier le message et le lien
          </Button>
          <Button size="sm" variant="secondary" onClick={() => copy('link', base)}>
            {copied === 'link' ? <Check className="size-4 text-emerald-600" /> : <Copy className="size-4" />}Copier le lien seul
          </Button>
        </div>
        <p className="text-xs text-slate-500">
          Chaque lien partagé est suivi : les candidatures reçues indiqueront le réseau d’origine (LinkedIn, WhatsApp…) dans la fiche du candidat et les rapports.
        </p>
      </div>
    </Dialog>
  )
}
