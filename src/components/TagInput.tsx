import { useState, type KeyboardEvent } from 'react'
import { Plus, X } from 'lucide-react'
import { cn } from '@/lib/utils'

/**
 * A list of short labels (skills, cities). Type and press Enter or comma to add;
 * paste "a, b, c" to add several. `suggestions` are offered as one-click chips.
 */
export function TagInput({ id, value, onChange, placeholder, suggestions = [], max = 30, maxLength = 60 }: {
  id?: string
  value: string[]
  onChange: (next: string[]) => void
  placeholder?: string
  suggestions?: string[]
  max?: number
  maxLength?: number
}) {
  const [draft, setDraft] = useState('')
  const has = (t: string) => value.some((v) => v.toLowerCase() === t.toLowerCase())

  function add(raw: string) {
    const parts = raw.split(/[,;\n]/).map((t) => t.trim().slice(0, maxLength)).filter(Boolean)
    const next = [...value]
    for (const p of parts) if (next.length < max && !next.some((v) => v.toLowerCase() === p.toLowerCase())) next.push(p)
    if (next.length !== value.length) onChange(next)
    setDraft('')
  }

  function onKeyDown(e: KeyboardEvent<HTMLInputElement>) {
    if (e.key === 'Enter' || e.key === ',') {
      e.preventDefault()
      add(draft)
    } else if (e.key === 'Backspace' && !draft && value.length) {
      onChange(value.slice(0, -1))
    }
  }

  const offered = suggestions.filter((s) => !has(s))

  return (
    <div className="space-y-2">
      <div className="flex min-h-10 flex-wrap items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-2 py-1.5 focus-within:border-brand-500 focus-within:ring-2 focus-within:ring-brand-500/20">
        {value.map((t) => (
          <span key={t} className="inline-flex items-center gap-1 rounded-md bg-slate-100 py-0.5 pl-2 pr-1 text-sm text-slate-700">
            {t}
            <button type="button" onClick={() => onChange(value.filter((v) => v !== t))} className="rounded p-0.5 text-slate-400 hover:bg-slate-200 hover:text-slate-700" aria-label={`Retirer ${t}`}>
              <X className="h-3 w-3" />
            </button>
          </span>
        ))}
        <input
          id={id}
          value={draft}
          onChange={(e) => (e.target.value.includes(',') ? add(e.target.value) : setDraft(e.target.value))}
          onKeyDown={onKeyDown}
          onBlur={() => draft.trim() && add(draft)}
          placeholder={value.length ? '' : placeholder}
          disabled={value.length >= max}
          className="min-w-32 flex-1 border-0 bg-transparent px-1 py-0.5 text-sm outline-none placeholder:text-slate-400"
        />
      </div>
      {!!offered.length && (
        <div className="flex flex-wrap gap-1.5">
          {offered.map((s) => (
            <button key={s} type="button" onClick={() => add(s)}
              className={cn('inline-flex items-center gap-1 rounded-md border border-dashed border-slate-300 px-2 py-0.5 text-xs text-slate-600 hover:border-brand-400 hover:text-brand-700')}>
              <Plus className="h-3 w-3" />{s}
            </button>
          ))}
        </div>
      )}
    </div>
  )
}
