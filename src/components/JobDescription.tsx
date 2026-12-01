import { Fragment, type ReactNode } from 'react'
import { cn } from '@/lib/utils'

/**
 * Mise en forme légère de la description d'une offre (stockée en texte brut) :
 *  - une ligne courte terminée par « : » (ex. « Missions : »), ou commençant par « # », est un titre → en gras ;
 *  - les lignes « - » ou « • » forment une liste à puces ;
 *  - **texte** met un passage en gras.
 */
type Block = { kind: 'title'; text: string } | { kind: 'list'; items: string[] } | { kind: 'para'; lines: string[] }

const BULLET = /^\s*[-•*]\s+/

export function isTitleLine(line: string) {
  const t = line.trim()
  if (!t || BULLET.test(line)) return false
  if (/^#{1,3}\s+\S/.test(t)) return true
  return /\s?:$/.test(t) && t.length <= 70
}

function parse(text: string): Block[] {
  const blocks: Block[] = []
  for (const raw of text.replace(/\r\n/g, '\n').split('\n')) {
    const last = blocks[blocks.length - 1]
    if (!raw.trim()) { blocks.push({ kind: 'para', lines: [] }); continue }
    if (isTitleLine(raw)) { blocks.push({ kind: 'title', text: raw.trim().replace(/^#{1,3}\s+/, '') }); continue }
    if (BULLET.test(raw)) {
      const item = raw.replace(BULLET, '').trim()
      if (!item) continue // puce vide du modèle
      if (last?.kind === 'list') last.items.push(item)
      else blocks.push({ kind: 'list', items: [item] })
      continue
    }
    if (last?.kind === 'para' && last.lines.length) last.lines.push(raw.trim())
    else blocks.push({ kind: 'para', lines: [raw.trim()] })
  }
  return blocks.filter((b) => b.kind !== 'para' || b.lines.length)
}

/** **gras** à l'intérieur d'une ligne */
function inline(text: string): ReactNode {
  const parts = text.split(/(\*\*[^*]+\*\*)/g)
  return parts.map((p, i) => (p.startsWith('**') && p.endsWith('**') && p.length > 4
    ? <strong key={i} className="font-semibold text-slate-900">{p.slice(2, -2)}</strong>
    : <Fragment key={i}>{p}</Fragment>))
}

export function JobDescription({ text, className }: { text: string; className?: string }) {
  const blocks = parse(text)
  return (
    <div className={cn('space-y-2 leading-relaxed text-slate-700', className)}>
      {blocks.map((b, i) =>
        b.kind === 'title' ? (
          <p key={i} className={cn('font-semibold text-slate-900', i > 0 && 'pt-2')}>{inline(b.text)}</p>
        ) : b.kind === 'list' ? (
          <ul key={i} className="list-disc space-y-1 pl-5">{b.items.map((it, j) => <li key={j}>{inline(it)}</li>)}</ul>
        ) : (
          <p key={i}>{b.lines.map((l, j) => <Fragment key={j}>{j > 0 && <br />}{inline(l)}</Fragment>)}</p>
        ),
      )}
    </div>
  )
}
