import { forwardRef, useSyncExternalStore, type ButtonHTMLAttributes, type InputHTMLAttributes, type ReactNode, type SelectHTMLAttributes, type TextareaHTMLAttributes } from 'react'
import { AlertTriangle, Loader2, RotateCw, Star, WifiOff, X } from 'lucide-react'
import { cn } from '@/lib/utils'
import { fieldErrors } from '@/lib/formValidation'

// ---------- Button ----------
type ButtonVariant = 'primary' | 'secondary' | 'ghost' | 'danger'
const buttonStyles: Record<ButtonVariant, string> = {
  primary: 'bg-brand-600 text-white hover:bg-brand-700',
  secondary: 'bg-white text-slate-700 border border-slate-300 hover:bg-slate-50',
  ghost: 'text-slate-600 hover:bg-slate-100',
  danger: 'bg-red-600 text-white hover:bg-red-700',
}

export interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant
  size?: 'sm' | 'md'
  loading?: boolean
}

export const Button = forwardRef<HTMLButtonElement, ButtonProps>(
  ({ variant = 'primary', size = 'md', loading, disabled, className, children, ...props }, ref) => (
    <button
      ref={ref}
      disabled={disabled || loading}
      className={cn(
        'inline-flex items-center justify-center gap-2 rounded-lg font-medium transition-colors',
        'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-500',
        'disabled:cursor-not-allowed disabled:opacity-60',
        size === 'sm' ? 'h-8 px-3 text-sm' : 'h-10 px-4 text-sm',
        buttonStyles[variant],
        className,
      )}
      {...props}
    >
      {loading && <Loader2 className="size-4 animate-spin" />}
      {children}
    </button>
  ),
)
Button.displayName = 'Button'

// ---------- Form controls ----------
const controlBase =
  'block w-full rounded-lg border border-slate-300 bg-white px-3 text-sm placeholder:text-slate-500 ' +
  'focus:border-brand-500 focus:outline-none focus:ring-2 focus:ring-brand-500/20 disabled:bg-slate-50 ' +
  'aria-invalid:border-red-600 aria-invalid:ring-2 aria-invalid:ring-red-600/15'

export const Input = forwardRef<HTMLInputElement, InputHTMLAttributes<HTMLInputElement>>(({ className, ...props }, ref) => (
  <input ref={ref} className={cn(controlBase, 'h-10', className)} {...props} />
))
Input.displayName = 'Input'

export const Textarea = forwardRef<HTMLTextAreaElement, TextareaHTMLAttributes<HTMLTextAreaElement>>(
  ({ className, ...props }, ref) => <textarea ref={ref} className={cn(controlBase, 'py-2', className)} {...props} />,
)
Textarea.displayName = 'Textarea'

export const Select = forwardRef<HTMLSelectElement, SelectHTMLAttributes<HTMLSelectElement>>(
  ({ className, ...props }, ref) => <select ref={ref} className={cn(controlBase, 'h-10', className)} {...props} />,
)
Select.displayName = 'Select'

/** Libellé + champ + aide. L'erreur de validation du champ `htmlFor` s'affiche juste en dessous. */
export function Field({ label, htmlFor, hint, children }: { label: string; htmlFor: string; hint?: string; children: ReactNode }) {
  const error = useSyncExternalStore(fieldErrors.subscribe, () => fieldErrors.get(htmlFor))
  return (
    <div className="space-y-1.5">
      <label htmlFor={htmlFor} className="block text-sm font-medium text-slate-700">
        {label}
      </label>
      {children}
      {error ? (
        <p id={`${htmlFor}-error`} className="flex items-start gap-1 text-xs font-medium text-red-700">
          <AlertTriangle className="mt-px size-3.5 shrink-0" aria-hidden />{error}
        </p>
      ) : hint ? <p className="text-xs text-slate-500">{hint}</p> : null}
    </div>
  )
}

/** Message d'erreur d'un champ qui n'est pas dans un <Field> (case à cocher isolée…). */
export function FieldError({ id }: { id: string }) {
  const error = useSyncExternalStore(fieldErrors.subscribe, () => fieldErrors.get(id))
  if (!error) return null
  return (
    <p id={`${id}-error`} className="mt-1.5 flex items-start gap-1 text-xs font-medium text-red-700">
      <AlertTriangle className="mt-px size-3.5 shrink-0" aria-hidden />{error}
    </p>
  )
}

// ---------- Layout helpers ----------
export function Card({ className, children }: { className?: string; children: ReactNode }) {
  return <div className={cn('rounded-lg border border-slate-200 bg-white', className)}>{children}</div>
}

export function PageHeader({ title, description, actions }: { title: string; description?: string; actions?: ReactNode }) {
  return (
    <div className="mb-6 flex flex-wrap items-end justify-between gap-4">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight text-slate-900">{title}</h1>
        {description && <p className="mt-1 text-sm text-slate-500">{description}</p>}
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
    </div>
  )
}

export function Badge({ tone = 'slate', children }: { tone?: 'slate' | 'green' | 'amber' | 'blue' | 'red' | 'violet'; children: ReactNode }) {
  const tones = {
    slate: 'bg-slate-100 text-slate-700',
    green: 'bg-emerald-50 text-emerald-700',
    amber: 'bg-amber-50 text-amber-700',
    blue: 'bg-sky-50 text-sky-700',
    red: 'bg-red-50 text-red-700',
    violet: 'bg-slate-800 text-white', // ardoise
  }
  return <span className={cn('inline-flex items-center rounded-full px-2 py-0.5 text-xs font-medium', tones[tone])}>{children}</span>
}

const NETWORK_ERROR = /failed to fetch|networkerror|load failed|network request failed|fetch failed/i

/** Rend un message technique compréhensible (réseau coupé, délai dépassé…). */
export function friendlyMessage(message: string) {
  if (NETWORK_ERROR.test(message)) return 'Impossible de joindre le serveur. Vérifiez votre connexion internet puis réessayez.'
  if (/jwt expired|invalid jwt|refresh token/i.test(message)) return 'Votre session a expiré. Reconnectez-vous pour continuer.'
  if (/permission denied|row-level security|42501/i.test(message)) return "Vous n'avez pas les droits nécessaires pour cette action."
  if (/timeout|timed out|57014/i.test(message)) return 'Le serveur met trop de temps à répondre. Réessayez dans un instant.'
  return message
}

/** Message d'erreur. Avec `onRetry`, propose de relancer l'action. */
export function Alert({ children, onRetry }: { children: ReactNode; onRetry?: () => void }) {
  const text = typeof children === 'string' ? friendlyMessage(children) : children
  const offline = typeof children === 'string' && NETWORK_ERROR.test(children)
  return (
    <div role="alert" className="flex items-start gap-2 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">
      {offline ? <WifiOff className="mt-0.5 size-4 shrink-0" aria-hidden /> : <AlertTriangle className="mt-0.5 size-4 shrink-0" aria-hidden />}
      <div className="flex-1">{text}</div>
      {onRetry && (
        <button type="button" onClick={onRetry} className="inline-flex shrink-0 items-center gap-1 rounded-md px-2 py-0.5 font-medium hover:bg-red-100">
          <RotateCw className="size-3.5" aria-hidden /> Réessayer
        </button>
      )}
    </div>
  )
}

/** État d'erreur pleine zone : explique, puis propose de réessayer ou de revenir. */
export function ErrorState({ title = 'Le chargement a échoué', message, onRetry, action }: { title?: string; message?: string; onRetry?: () => void; action?: ReactNode }) {
  return (
    <div role="alert" className="flex flex-col items-center justify-center px-6 py-14 text-center">
      <div className="mb-3 rounded-full bg-red-50 p-3 text-red-700"><AlertTriangle className="size-5" /></div>
      <h3 className="text-sm font-semibold text-slate-900">{title}</h3>
      {message && <p className="mt-1 max-w-sm text-sm text-slate-600">{friendlyMessage(message)}</p>}
      <div className="mt-4 flex flex-wrap justify-center gap-2">
        {onRetry && <Button variant="secondary" onClick={onRetry}><RotateCw className="size-4" /> Réessayer</Button>}
        {action}
      </div>
    </div>
  )
}

// ---------- Squelettes de chargement ----------
export function Skeleton({ className }: { className?: string }) {
  return <div className={cn('animate-pulse rounded-md bg-slate-200/70', className)} aria-hidden />
}

/** Lignes fantômes pour une liste ou un tableau en cours de chargement. */
export function SkeletonRows({ rows = 5 }: { rows?: number }) {
  return (
    <div className="divide-y divide-slate-100" role="status" aria-label="Chargement en cours">
      {Array.from({ length: rows }, (_, i) => (
        <div key={i} className="flex items-center gap-3 px-5 py-4">
          <Skeleton className="size-9 rounded-full" />
          <div className="flex-1 space-y-2">
            <Skeleton className={cn('h-3.5', i % 2 ? 'w-1/3' : 'w-1/2')} />
            <Skeleton className="h-3 w-1/4" />
          </div>
          <Skeleton className="hidden h-6 w-20 rounded-full sm:block" />
        </div>
      ))}
    </div>
  )
}

/** Squelette d'une page entière : titre, cartes et contenu. */
export function PageSkeleton() {
  return (
    <div className="space-y-6" role="status" aria-label="Chargement de la page">
      <div className="space-y-2"><Skeleton className="h-7 w-56" /><Skeleton className="h-4 w-80 max-w-full" /></div>
      <div className="grid gap-4 sm:grid-cols-3">
        {[0, 1, 2].map((i) => <div key={i} className="rounded-lg border border-slate-200 bg-white p-5"><Skeleton className="h-3 w-24" /><Skeleton className="mt-3 h-7 w-16" /></div>)}
      </div>
      <div className="rounded-lg border border-slate-200 bg-white"><SkeletonRows rows={4} /></div>
    </div>
  )
}

export function Spinner({ className }: { className?: string }) {
  return <Loader2 className={cn('size-5 animate-spin text-slate-500', className)} />
}

export function EmptyState({ icon, title, description, action }: { icon: ReactNode; title: string; description: string; action?: ReactNode }) {
  return (
    <div className="flex flex-col items-center justify-center px-6 py-14 text-center">
      <div className="mb-3 rounded-full bg-brand-50 p-3 text-brand-700">{icon}</div>
      <h3 className="text-sm font-semibold text-slate-900">{title}</h3>
      <p className="mt-1 max-w-sm text-sm text-slate-500">{description}</p>
      {action && <div className="mt-4">{action}</div>}
    </div>
  )
}

// ---------- Dialog ----------
export function Dialog({ open, onClose, title, children, footer, size = 'md' }: {
  open: boolean
  onClose: () => void
  title: string
  children: ReactNode
  footer?: ReactNode
  size?: 'md' | 'lg'
}) {
  if (!open) return null
  return (
    <div className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto p-4 sm:items-center" role="dialog" aria-modal="true" aria-label={title}>
      <div className="fixed inset-0 bg-slate-900/40" onClick={onClose} />
      <div className={cn('relative w-full rounded-lg border border-slate-200 bg-white', size === 'lg' ? 'max-w-2xl' : 'max-w-md')}>
        <div className="flex items-center justify-between border-b border-slate-200 px-5 py-4">
          <h2 className="text-base font-semibold text-slate-900">{title}</h2>
          <button type="button" onClick={onClose} className="rounded-md p-1 text-slate-500 hover:bg-slate-100" aria-label="Fermer">
            <X className="size-4" />
          </button>
        </div>
        <div className="px-5 py-4">{children}</div>
        {footer && <div className="flex justify-end gap-2 border-t border-slate-200 px-5 py-3">{footer}</div>}
      </div>
    </div>
  )
}

export function Checkbox({ label, ...props }: InputHTMLAttributes<HTMLInputElement> & { label: ReactNode }) {
  return (
    <label className="inline-flex cursor-pointer items-center gap-2 text-sm text-slate-700">
      <input type="checkbox" className="size-4 rounded border-slate-300 accent-brand-600" {...props} />
      {label}
    </label>
  )
}

// ---------- Stars ----------
export function Stars({ value, onChange, size = 'sm', disabled }: { value: number; onChange?: (v: number) => void; size?: 'sm' | 'md'; disabled?: boolean }) {
  const cls = size === 'md' ? 'size-5' : 'size-3.5'
  return (
    <span className="inline-flex items-center gap-0.5" aria-label={`Note : ${value} sur 5`}>
      {[1, 2, 3, 4, 5].map((n) => {
        const star = <Star className={cn(cls, n <= value ? 'fill-amber-400 text-amber-400' : 'text-slate-300')} />
        return onChange ? (
          <button
            key={n}
            type="button"
            disabled={disabled}
            onClick={(e) => { e.stopPropagation(); onChange(n === value ? 0 : n) }}
            className="rounded p-0.5 hover:bg-amber-50 disabled:opacity-50"
            aria-label={`${n} étoile${n > 1 ? 's' : ''}`}
          >
            {star}
          </button>
        ) : (
          <span key={n}>{star}</span>
        )
      })}
    </span>
  )
}

export function Avatar({ text, className }: { text: string; className?: string }) {
  return (
    <span className={cn('flex size-9 shrink-0 items-center justify-center rounded-full bg-slate-100 text-xs font-semibold text-slate-700', className)}>
      {text}
    </span>
  )
}
