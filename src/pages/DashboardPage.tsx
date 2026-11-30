import { useQuery } from '@tanstack/react-query'
import { Link } from 'react-router'
import { InterviewItem } from '@/components/interviews/InterviewItem'
import { formatDay } from '@/lib/interviews'
import { Briefcase, Building2, CalendarClock, Check, MapPin, Users } from 'lucide-react'
import { supabase } from '@/lib/supabase'
import { unwrap } from '@/lib/utils'
import { useProfile, useRole } from '@/lib/auth'
import { Constants, type Enums } from '@/lib/database.types'
import { Alert, Button, Card, PageHeader, PageSkeleton, SkeletonRows } from '@/components/ui'
import { cn } from '@/lib/utils'
import { OPENING_STATUS, STAGE_LABELS } from '@/lib/constants'


function useDashboardStats() {
  return useQuery({
    queryKey: ['dashboard-stats'],
    queryFn: async () => {
      const [openings, stages, applicants, locations, departments] = await Promise.all([
        supabase.from('opening_status_counts').select('*').then(unwrap),
        supabase.from('pipeline_stage_counts').select('*').then(unwrap),
        supabase.from('applicants').select('id', { count: 'exact', head: true }),
        supabase.from('locations').select('id', { count: 'exact', head: true }),
        supabase.from('departments').select('id', { count: 'exact', head: true }),
      ])
      const byStatus = Object.fromEntries((openings ?? []).map((r) => [r.status, r.total ?? 0]))
      const byStage = Object.fromEntries((stages ?? []).map((r) => [r.stage, r.total ?? 0]))
      return {
        openings: byStatus as Partial<Record<Enums<'opening_status'>, number>>,
        stages: byStage as Partial<Record<Enums<'applicant_stage'>, number>>,
        applicants: applicants.count ?? 0,
        locations: locations.count ?? 0,
        departments: departments.count ?? 0,
      }
    },
  })
}

function Stat({ label, value, icon: Icon, to }: { label: string; value: number; icon: typeof Users; to: string }) {
  return (
    <Link to={to} className="group">
      <Card className="flex items-center gap-4 p-5 transition-colors group-hover:border-brand-300">
        <div className="rounded-lg bg-brand-50 p-2.5 text-brand-700"><Icon className="size-5" /></div>
        <div>
          <p className="text-sm text-slate-500">{label}</p>
          <p className="text-2xl font-semibold tabular-nums">{value}</p>
        </div>
      </Card>
    </Link>
  )
}

function UpcomingInterviews() {
  const { data, isLoading } = useQuery({
    queryKey: ['dashboard-upcoming'],
    queryFn: async () =>
      unwrap(
        await supabase
          .from('interview_list')
          .select('*')
          .eq('status', 'scheduled')
          .gte('scheduled_at', new Date().toISOString())
          .order('scheduled_at')
          .limit(5),
      ),
  })
  return (
    <Card>
      <div className="flex items-center justify-between border-b border-slate-100 px-5 py-3">
        <h2 className="text-sm font-semibold text-slate-900">Entretiens à venir</h2>
        <Link to="/interviews" className="text-xs font-medium text-brand-700 hover:underline">Tout voir</Link>
      </div>
      {isLoading ? (
        <SkeletonRows />
      ) : !data?.length ? (
        <p className="flex items-center gap-2 px-5 py-6 text-sm text-slate-500"><CalendarClock className="size-4" />Aucun entretien planifié.</p>
      ) : (
        <div className="divide-y divide-slate-100">
          {data.map((r, i) => {
            const day = formatDay(r.scheduled_at!)
            const newDay = i === 0 || formatDay(data[i - 1].scheduled_at!) !== day
            return (
              <div key={r.id}>
                {newDay && <p className="px-4 pt-2 text-[11px] font-medium uppercase tracking-wide text-slate-500">{day}</p>}
                <InterviewItem row={r} />
              </div>
            )
          })}
        </div>
      )}
    </Card>
  )
}

type Stats = NonNullable<ReturnType<typeof useDashboardStats>['data']>

/** Premiers pas : tant que l'espace est vide, on montre le chemin et UNE seule action, la suivante. */
function GettingStarted({ data }: { data: Stats }) {
  const { canEdit } = useRole()
  const total = Object.values(data.openings).reduce((a, b) => a + (b ?? 0), 0)
  const steps = [
    { done: data.locations > 0, label: 'Ajouter un site de travail', hint: 'Où se trouvent vos postes (ville, pays).', to: '/settings/locations/new', cta: 'Ajouter un site' },
    { done: total > 0, label: 'Créer votre première offre', hint: 'Intitulé, description, compétences recherchées.', to: '/openings/new', cta: 'Créer une offre' },
    { done: (data.openings.published ?? 0) > 0, label: 'Publier l’offre', hint: 'Elle apparaît sur votre page carrières.', to: '/openings', cta: 'Publier une offre' },
    { done: data.applicants > 0, label: 'Recevoir un premier candidat', hint: 'Partagez le lien de l’offre ou ajoutez un candidat.', to: '/applications/new', cta: 'Ajouter un candidat' },
  ]
  const next = steps.find((s) => !s.done)
  if (!next) return null
  const done = steps.filter((s) => s.done).length
  return (
    <Card className="p-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h2 className="text-base font-semibold text-slate-900">Bienvenue sur Profiler — lançons votre premier recrutement</h2>
          <p className="mt-1 text-sm text-slate-600">{done} étape{done > 1 ? 's' : ''} sur {steps.length} terminée{done > 1 ? 's' : ''}.</p>
        </div>
        {canEdit && <Link to={next.to}><Button>{next.cta}</Button></Link>}
      </div>
      <div className="mt-4 h-1.5 rounded-full bg-slate-100"><div className="h-full rounded-full bg-brand-600" style={{ width: `${(done / steps.length) * 100}%` }} /></div>
      <ol className="mt-5 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {steps.map((s, i) => (
          <li key={s.label} className={cn('rounded-lg border p-3 text-sm', s === next ? 'border-brand-300 bg-brand-50/50' : 'border-slate-200')}>
            <span className={cn('mb-2 flex size-6 items-center justify-center rounded-full text-xs font-semibold', s.done ? 'bg-emerald-600 text-white' : 'bg-slate-100 text-slate-700')}>
              {s.done ? <Check className="size-3.5" aria-label="Terminé" /> : i + 1}
            </span>
            <p className={cn('font-medium', s.done ? 'text-slate-500 line-through' : 'text-slate-900')}>{s.label}</p>
            <p className="mt-0.5 text-xs text-slate-600">{s.hint}</p>
          </li>
        ))}
      </ol>
      {!canEdit && <p className="mt-4 text-xs text-slate-600">Votre rôle est en lecture seule : un recruteur ou un administrateur doit réaliser ces étapes.</p>}
    </Card>
  )
}

export function DashboardPage() {
  const { data: profile } = useProfile()
  const { data, isLoading, error, refetch } = useDashboardStats()

  const totalOpenings = data ? Object.values(data.openings).reduce((a, b) => a + (b ?? 0), 0) : 0
  const pipelineMax = data ? Math.max(1, ...Object.values(data.stages).map((v) => v ?? 0)) : 1

  return (
    <>
      <PageHeader
        title={profile ? `Bonjour ${profile.first_name}` : 'Tableau de bord'}
        description={profile?.company ? `Vue d'ensemble du recrutement — ${profile.company.name}` : undefined}
      />

      {isLoading && <PageSkeleton />}
      {error && <Alert onRetry={() => refetch()}>{error.message}</Alert>}

      {data && (
        <div className="space-y-6">
          <GettingStarted data={data} />
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <Stat label="Offres d'emploi" value={totalOpenings} icon={Briefcase} to="/openings" />
            <Stat label="Candidats" value={data.applicants} icon={Users} to="/applications" />
            <Stat label="Sites" value={data.locations} icon={MapPin} to="/settings/locations" />
            <Stat label="Départements" value={data.departments} icon={Building2} to="/settings/departments" />
          </div>

          <div className="grid gap-6 lg:grid-cols-3">
            <Card className="p-5 lg:col-span-2">
              <h2 className="text-sm font-semibold text-slate-900">Candidats par étape</h2>
              <ul className="mt-4 space-y-3">
                {Constants.public.Enums.applicant_stage.map((stage) => {
                  const value = data.stages[stage] ?? 0
                  return (
                    <li key={stage} className="grid grid-cols-[7rem_1fr_2.5rem] items-center gap-3 text-sm">
                      <span className="text-slate-600">{STAGE_LABELS[stage]}</span>
                      <div className="h-2 rounded-full bg-slate-100">
                        <div className="h-2 rounded-full bg-slate-700" style={{ width: `${(value / pipelineMax) * 100}%` }} />
                      </div>
                      <span className="text-right font-medium tabular-nums">{value}</span>
                    </li>
                  )
                })}
              </ul>
            </Card>

            <Card className="p-5">
              <h2 className="text-sm font-semibold text-slate-900">Offres par statut</h2>
              <ul className="mt-4 divide-y divide-slate-100">
                {Constants.public.Enums.opening_status.map((status) => (
                  <li key={status} className="flex items-center justify-between py-2.5 text-sm">
                    <span className="text-slate-600">{OPENING_STATUS[status].label}</span>
                    <span className="font-medium tabular-nums">{data.openings[status] ?? 0}</span>
                  </li>
                ))}
              </ul>
            </Card>
          </div>

          <UpcomingInterviews />
        </div>
      )}
    </>
  )
}
