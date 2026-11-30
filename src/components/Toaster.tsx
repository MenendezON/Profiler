import { useEffect, useSyncExternalStore } from 'react'
import { Link } from 'react-router'
import { CheckCircle2, Info, PartyPopper, X } from 'lucide-react'
import { cn } from '@/lib/utils'

/** Notification de succès : on confirme, on félicite, puis on montre la suite. */
export interface Toast {
  id: number
  title: string
  description?: string
  /** Étape suivante proposée (lien interne). */
  next?: { label: string; to: string }
  tone?: 'success' | 'celebrate' | 'info'
}

let toasts: Toast[] = []
let seq = 0
const listeners = new Set<() => void>()
const emit = () => listeners.forEach((l) => l())

export function notify(t: Omit<Toast, 'id'>) {
  const toast = { ...t, id: ++seq }
  toasts = [...toasts.slice(-2), toast]
  emit()
  setTimeout(() => dismiss(toast.id), t.next ? 9000 : 5000)
  return toast.id
}

export function dismiss(id: number) {
  toasts = toasts.filter((t) => t.id !== id)
  emit()
}

const subscribe = (l: () => void) => {
  listeners.add(l)
  return () => void listeners.delete(l)
}

export function Toaster() {
  const items = useSyncExternalStore(subscribe, () => toasts)
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && items.length && dismiss(items[items.length - 1].id)
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [items])

  return (
    <div aria-live="polite" className="pointer-events-none fixed inset-x-0 bottom-0 z-[60] flex flex-col items-center gap-2 p-4 sm:items-end">
      {items.map((t) => {
        const Icon = t.tone === 'celebrate' ? PartyPopper : t.tone === 'info' ? Info : CheckCircle2
        return (
          <div key={t.id} role="status" className="toast-in pointer-events-auto flex w-full max-w-sm items-start gap-3 rounded-lg border border-slate-200 border-l-4 border-l-emerald-600 bg-white p-4">
            <Icon className={cn('mt-0.5 size-5 shrink-0', t.tone === 'info' ? 'text-slate-600' : 'text-emerald-700')} aria-hidden />
            <div className="min-w-0 flex-1">
              <p className="text-sm font-semibold text-slate-900">{t.title}</p>
              {t.description && <p className="mt-0.5 text-sm text-slate-600">{t.description}</p>}
              {t.next && (
                <Link to={t.next.to} onClick={() => dismiss(t.id)} className="mt-2 inline-block text-sm font-medium text-brand-700 hover:underline">
                  {t.next.label} →
                </Link>
              )}
            </div>
            <button onClick={() => dismiss(t.id)} className="rounded p-0.5 text-slate-500 hover:bg-slate-100" aria-label="Fermer la notification">
              <X className="size-4" />
            </button>
          </div>
        )
      })}
    </div>
  )
}
