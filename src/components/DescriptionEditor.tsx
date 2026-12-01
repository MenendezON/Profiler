import { useRef, useState } from 'react'
import { Bold, Heading, List } from 'lucide-react'
import { Textarea } from './ui'
import { JobDescription } from './JobDescription'

/** Remplace le texte de la zone de saisie en passant par le setter natif, pour que React et les brouillons le voient. */
function setValue(el: HTMLTextAreaElement, value: string, selStart: number, selEnd: number) {
  Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value')!.set!.call(el, value)
  el.dispatchEvent(new Event('input', { bubbles: true }))
  el.focus()
  el.setSelectionRange(selStart, selEnd)
}

/**
 * Description d'offre : texte brut avec une petite barre d'outils (titre, gras, liste)
 * et un aperçu tel que le verront les candidats (titres en gras, puces).
 */
export function DescriptionEditor({ id, name, defaultValue }: { id: string; name: string; defaultValue: string }) {
  const ref = useRef<HTMLTextAreaElement>(null)
  const [text, setText] = useState(defaultValue)

  // Lignes touchées par la sélection
  const lines = (el: HTMLTextAreaElement) => {
    const v = el.value
    const start = v.lastIndexOf('\n', el.selectionStart - 1) + 1
    let end = v.indexOf('\n', el.selectionEnd)
    if (end === -1) end = v.length
    return { v, start, end, block: v.slice(start, end) }
  }

  const title = () => {
    const el = ref.current!; const { v, start, end, block } = lines(el)
    const next = block.split('\n').map((l) => {
      const t = l.replace(/^\s*[-•*]\s+/, '').trim().replace(/\s*:$/, '')
      return t ? `${t} :` : l
    }).join('\n')
    setValue(el, v.slice(0, start) + next + v.slice(end), start, start + next.length)
  }
  const bold = () => {
    const el = ref.current!; const v = el.value; const a = el.selectionStart; const b = el.selectionEnd
    const sel = v.slice(a, b) || 'texte en gras'
    const next = `**${sel}**`
    setValue(el, v.slice(0, a) + next + v.slice(b), a + 2, a + 2 + sel.length)
  }
  const list = () => {
    const el = ref.current!; const { v, start, end, block } = lines(el)
    const next = block.split('\n').map((l) => (/^\s*[-•*]\s+/.test(l) ? l : `- ${l.trim()}`)).join('\n')
    setValue(el, v.slice(0, start) + next + v.slice(end), start, start + next.length)
  }

  const tool = 'inline-flex items-center gap-1.5 rounded-md px-2 py-1 text-xs font-medium text-slate-700 hover:bg-white hover:text-slate-900'
  return (
    <div className="space-y-3">
      <div className="overflow-hidden rounded-lg border border-slate-300 focus-within:border-brand-500 focus-within:ring-2 focus-within:ring-brand-500/20">
        <div className="flex flex-wrap items-center gap-1 border-b border-slate-200 bg-slate-50 px-2 py-1" role="toolbar" aria-label="Mise en forme de la description">
          <button type="button" className={tool} onClick={title} title="Transformer la ligne en titre (en gras)"><Heading className="size-3.5" />Titre</button>
          <button type="button" className={tool} onClick={bold} title="Mettre la sélection en gras"><Bold className="size-3.5" />Gras</button>
          <button type="button" className={tool} onClick={list} title="Liste à puces"><List className="size-3.5" />Liste</button>
          <span className="ml-auto hidden text-[11px] text-slate-500 sm:block">Ligne finissant par « : » = titre en gras</span>
        </div>
        <Textarea ref={ref} id={id} name={name} rows={12} defaultValue={defaultValue} onChange={(e) => setText(e.target.value)}
          className="rounded-none border-0 focus:ring-0" />
      </div>
      {text.trim() && (
        <div className="rounded-lg border border-dashed border-slate-300 bg-slate-50/60 px-4 py-3">
          <p className="mb-2 text-[11px] font-medium uppercase tracking-wide text-slate-500">Aperçu pour les candidats</p>
          <JobDescription text={text} className="text-sm" />
        </div>
      )}
    </div>
  )
}
