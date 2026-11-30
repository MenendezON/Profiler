import { useEffect, useId, useMemo, useRef, useState, type KeyboardEvent } from 'react'
import { ChevronDown, X } from 'lucide-react'
import { cn } from '@/lib/utils'
import { DOMAINS, domainLabel, fold, type DomainValue } from '@/lib/domains'

interface Option extends DomainValue { label: string }

const ALL: Option[] = DOMAINS.flatMap((d) => [
  { domain: d.name, subdomain: '', label: d.name },
  ...d.subdomains.map((s) => ({ domain: d.name, subdomain: s, label: `${d.name} › ${s}` })),
])

/**
 * Champ « Domaine » avec recherche : on tape quelques lettres (sans se soucier des accents),
 * puis on choisit un domaine ou un sous-domaine. `name` ajoute deux champs cachés
 * (`domain`, `subdomain`) pour les formulaires lus avec FormData.
 */
export function DomainPicker({ id, value, onChange, name, placeholder = 'Rechercher un domaine…', emptyLabel, required, className }: {
  id?: string
  value: DomainValue
  onChange: (v: DomainValue) => void
  name?: boolean
  placeholder?: string
  /** Texte affiché quand rien n'est choisi (ex. « Tous les domaines » dans un filtre). */
  emptyLabel?: string
  required?: boolean
  className?: string
}) {
  const [open, setOpen] = useState(false)
  const [query, setQuery] = useState('')
  const [active, setActive] = useState(0)
  const box = useRef<HTMLDivElement>(null)
  const list = useRef<HTMLUListElement>(null)
  const listId = useId()

  const options = useMemo(() => {
    const q = fold(query)
    if (!q) return ALL
    return ALL.filter((o) => fold(o.label).includes(q))
  }, [query])

  useEffect(() => setActive(0), [query, open])
  useEffect(() => {
    const close = (e: MouseEvent) => { if (box.current && !box.current.contains(e.target as Node)) { setOpen(false); setQuery('') } }
    document.addEventListener('mousedown', close)
    return () => document.removeEventListener('mousedown', close)
  }, [])
  useEffect(() => {
    list.current?.querySelector<HTMLElement>(`[data-index="${active}"]`)?.scrollIntoView({ block: 'nearest' })
  }, [active])

  function pick(o: DomainValue) {
    onChange({ domain: o.domain, subdomain: o.subdomain })
    setOpen(false)
    setQuery('')
  }

  function onKeyDown(e: KeyboardEvent<HTMLInputElement>) {
    if (e.key === 'ArrowDown') { e.preventDefault(); setOpen(true); setActive((a) => Math.min(a + 1, options.length - 1)) }
    else if (e.key === 'ArrowUp') { e.preventDefault(); setActive((a) => Math.max(a - 1, 0)) }
    else if (e.key === 'Enter') { if (open && options[active]) { e.preventDefault(); pick(options[active]) } }
    else if (e.key === 'Escape') { setOpen(false); setQuery('') }
  }

  const label = domainLabel(value)

  return (
    <div ref={box} className={cn('relative', className)}>
      {name && <><input type="hidden" name="domain" value={value.domain} /><input type="hidden" name="subdomain" value={value.subdomain} /></>}
      <div className="relative">
        <input
          id={id}
          role="combobox"
          aria-expanded={open}
          aria-controls={listId}
          aria-autocomplete="list"
          autoComplete="off"
          required={required && !value.domain}
          value={open ? query : label}
          placeholder={open ? (label || placeholder) : (emptyLabel ?? placeholder)}
          onFocus={() => setOpen(true)}
          onClick={() => setOpen(true)}
          onChange={(e) => { setQuery(e.target.value); setOpen(true) }}
          onKeyDown={onKeyDown}
          className={cn(
            'block w-full truncate rounded-lg border border-slate-300 bg-white py-2 pl-3 pr-14 text-sm shadow-sm outline-none',
            'placeholder:text-slate-400 focus:border-brand-500 focus:ring-2 focus:ring-brand-500/20',
            !open && !label && emptyLabel && 'placeholder:text-slate-700',
          )}
        />
        <div className="absolute inset-y-0 right-2 flex items-center gap-0.5">
          {value.domain && (
            <button type="button" onClick={() => onChange({ domain: '', subdomain: '' })} className="rounded p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700" aria-label="Effacer le domaine">
              <X className="size-3.5" />
            </button>
          )}
          <ChevronDown className="pointer-events-none size-4 text-slate-400" />
        </div>
      </div>
      {open && (
        <ul ref={list} id={listId} role="listbox" className="absolute z-30 mt-1 max-h-72 w-full min-w-64 overflow-auto rounded-lg border border-slate-200 bg-white py-1 text-sm shadow-lg">
          {!options.length && <li className="px-3 py-2 text-slate-500">Aucun domaine ne correspond. Choisissez « Autre ».</li>}
          {options.map((o, i) => (
            <li
              key={o.label}
              data-index={i}
              role="option"
              aria-selected={o.domain === value.domain && o.subdomain === value.subdomain}
              onMouseDown={(e) => { e.preventDefault(); pick(o) }}
              onMouseEnter={() => setActive(i)}
              className={cn(
                'cursor-pointer px-3 py-1.5',
                o.subdomain ? 'pl-7 text-slate-600' : 'font-medium text-slate-900',
                i === active && 'bg-brand-50 text-brand-800',
              )}
            >
              {o.subdomain ? (query ? o.label : o.subdomain) : o.domain}
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}
