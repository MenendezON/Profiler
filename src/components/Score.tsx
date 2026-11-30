import type { ReactNode } from 'react'
import { Ban, Check, Minus, X } from 'lucide-react'
import { cn } from '@/lib/utils'
import { COMPONENT_LABELS, scoreBand, type ScoreDetails } from '@/lib/scoring'

const TONE: Record<'green' | 'amber' | 'red', string> = {
  green: 'bg-emerald-50 text-emerald-700 ring-emerald-600/20',
  amber: 'bg-amber-50 text-amber-800 ring-amber-600/20',
  red: 'bg-rose-50 text-rose-700 ring-rose-600/20',
}

/** Compact score pill for lists: "82" in the band colour, or a knockout marker. */
export function ScoreBadge({ score, knockout, className }: { score: number | null | undefined; knockout?: boolean | null; className?: string }) {
  if (score == null) {
    return <span className={cn('inline-flex h-6 min-w-9 items-center justify-center rounded-md text-xs text-slate-400', className)} title="Aucun critère de notation sur cette offre">—</span>
  }
  const band = scoreBand(score)
  return (
    <span className={cn('inline-flex items-center gap-1', className)}>
      <span className={cn('inline-flex h-6 min-w-9 items-center justify-center rounded-md px-1.5 text-xs font-semibold tabular-nums ring-1 ring-inset', TONE[band.tone])}
        title={`${band.label} — ${score}/100`}>
        {score}
      </span>
      {knockout && (
        <span className="inline-flex h-6 items-center gap-1 rounded-md bg-slate-900 px-1.5 text-[11px] font-medium text-white" title="Réponse éliminatoire">
          <Ban className="h-3 w-3" /> Éliminé
        </span>
      )}
    </span>
  )
}

/** Full breakdown for the candidate panel: one bar per criterion and what matched or not. */
export function ScoreBreakdown({ details }: { details: ScoreDetails }) {
  if (details.score == null) {
    return (
      <p className="text-sm text-slate-500">
        {details.reason === 'no_opening'
          ? "Les candidats du vivier sont notés une fois rattachés à une offre."
          : "Cette offre n'a pas encore de critères de notation. Ajoutez des compétences requises, une expérience minimale ou des réponses attendues pour classer les candidats automatiquement."}
      </p>
    )
  }
  const band = scoreBand(details.score)
  return (
    <div className="space-y-4">
      <div className="flex items-center gap-3">
        <span className={cn('inline-flex h-12 w-14 items-center justify-center rounded-lg text-xl font-semibold tabular-nums ring-1 ring-inset', TONE[band.tone])}>{details.score}</span>
        <div>
          <p className="text-sm font-medium text-slate-900">{band.label}</p>
          <p className="text-xs text-slate-500">Calculée selon les critères de l'offre. Une aide au tri, pas une décision.</p>
        </div>
      </div>

      {!!details.knockout?.length && (
        <div className="flex gap-2 rounded-lg bg-slate-900 px-3 py-2 text-sm text-white">
          <Ban className="mt-0.5 h-4 w-4 shrink-0" />
          <span>Éliminatoire : {details.knockout.join(', ')}</span>
        </div>
      )}

      <ul className="space-y-3">
        {details.components?.map((c) => (
          <li key={c.key}>
            <div className="flex items-baseline justify-between text-sm">
              <span className="font-medium text-slate-700">{COMPONENT_LABELS[c.key]}</span>
              <span className="tabular-nums text-slate-500">{fmt(c.earned)} / {c.weight}</span>
            </div>
            <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-slate-100">
              <div className="h-full rounded-full bg-brand-500" style={{ width: `${Math.round((100 * c.earned) / c.weight)}%` }} />
            </div>
            <div className="mt-1.5 text-xs text-slate-600">{describe(c)}</div>
          </li>
        ))}
      </ul>
    </div>
  )
}

const fmt = (n: number) => (Number.isInteger(n) ? String(n) : n.toFixed(1))

function Item({ ok, children }: { ok: boolean | null; children: ReactNode }) {
  const Icon = ok === null ? Minus : ok ? Check : X
  return (
    <span className={cn('inline-flex items-center gap-1 rounded px-1.5 py-0.5', ok === null ? 'bg-slate-100 text-slate-500' : ok ? 'bg-emerald-50 text-emerald-700' : 'bg-rose-50 text-rose-700')}>
      <Icon className="h-3 w-3" />{children}
    </span>
  )
}

function describe(c: NonNullable<ScoreDetails['components']>[number]) {
  switch (c.key) {
    case 'required_skills':
    case 'preferred_skills':
      return (
        <div className="flex flex-wrap gap-1">
          {c.matched.map((s) => <Item key={s} ok>{s}</Item>)}
          {c.missing.map((s) => <Item key={s} ok={false}>{s}</Item>)}
        </div>
      )
    case 'experience':
      return `${c.years} an${c.years > 1 ? 's' : ''} déclaré${c.years > 1 ? 's' : ''}, ${c.required} requis`
    case 'answers':
      return (
        <div className="flex flex-wrap gap-1">
          {c.questions.map((q) => (
            <Item key={q.id} ok={q.answered === false ? null : q.ok >= 1 ? true : q.ok <= 0 ? false : null}>
              {q.title}{q.answered === false ? ' (sans réponse)' : q.ok > 0 && q.ok < 1 ? ` (${Math.round(q.ok * 100)} %)` : ''}{q.knockout ? ' · éliminatoire' : ''}
            </Item>
          ))}
        </div>
      )
    case 'location':
      return `${c.city || 'Ville non renseignée'} — souhaitées : ${c.wanted.join(', ')}`
    case 'resume':
      return c.has_resume ? 'CV au dossier' : 'Pas de CV au dossier'
  }
}
