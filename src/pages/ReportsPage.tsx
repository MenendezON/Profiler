import { Link, useSearchParams } from 'react-router'
import { useQuery } from '@tanstack/react-query'
import { Download } from 'lucide-react'
import { supabase } from '@/lib/supabase'
import { cn, unwrap } from '@/lib/utils'
import { OPENING_STATUS, STAGE_LABELS } from '@/lib/constants'
import type { Enums } from '@/lib/database.types'
import { Alert, Badge, Button, Card, Input, PageHeader, Select, SkeletonRows } from '@/components/ui'
import { BarList, ColumnChart, SERIES, SegmentedBar, TableView } from '@/components/charts'
import { sourceLabel } from '@/lib/applications'

interface Report {
  applications: number
  hires: number
  avg_days_to_hire: number | null
  rejected: number
  in_pipeline: number
  funnel: { stage: Enums<'applicant_stage'>; count: number }[]
  by_week: { week: string; count: number }[]
  by_domain: { domain: string; count: number; hired: number }[]
  by_source: { source: string | null; count: number; hired: number }[]
  by_opening: { opening_id: string; title: string; code: string; status: Enums<'opening_status'>; total: number; active: number; interviewed: number; hired: number; rejected: number }[]
  interviews: { total: number; scheduled: number; completed: number; cancelled: number; hire: number; maybe: number; no_hire: number }
}

const iso = (d: Date) => d.toISOString().slice(0, 10)
const daysAgo = (n: number) => { const d = new Date(); d.setDate(d.getDate() - n); return iso(d) }

const PRESETS: { id: string; label: string; from: () => string }[] = [
  { id: '30', label: '30 derniers jours', from: () => daysAgo(29) },
  { id: '90', label: '90 derniers jours', from: () => daysAgo(89) },
  { id: 'year', label: 'Cette année', from: () => `${new Date().getFullYear()}-01-01` },
  { id: '365', label: '12 derniers mois', from: () => daysAgo(364) },
]

const pct = (part: number, whole: number) => (whole ? `${Math.round((part / whole) * 100)} %` : '–')

function downloadCsv(name: string, rows: (string | number | null)[][]) {
  const esc = (v: string | number | null) => {
    const s = v === null ? '' : String(v)
    return /[",;\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s
  }
  // BOM pour qu'Excel lise les accents ; point-virgule : séparateur attendu par Excel en français
  const blob = new Blob(['﻿' + rows.map((r) => r.map(esc).join(';')).join('\r\n')], { type: 'text/csv;charset=utf-8' })
  const a = document.createElement('a')
  a.href = URL.createObjectURL(blob)
  a.download = name
  a.click()
  setTimeout(() => URL.revokeObjectURL(a.href), 1000)
}

export function ReportsPage() {
  const [params, setParams] = useSearchParams()
  const preset = params.get('range') ?? (params.get('from') ? 'custom' : '90')
  const from = preset === 'custom' ? params.get('from') ?? daysAgo(89) : PRESETS.find((p) => p.id === preset)?.from() ?? daysAgo(89)
  const to = preset === 'custom' ? params.get('to') ?? iso(new Date()) : iso(new Date())
  const opening = params.get('opening') ?? ''

  const set = (changes: Record<string, string | null>) => {
    const next = new URLSearchParams(params)
    for (const [k, v] of Object.entries(changes)) {
      if (v) next.set(k, v)
      else next.delete(k)
    }
    setParams(next, { replace: true })
  }

  const openings = useQuery({
    queryKey: ['openings', 'options'],
    queryFn: async () => unwrap(await supabase.from('openings').select('id, title, code').order('created_at', { ascending: false })),
  })

  const report = useQuery({
    queryKey: ['report', from, to, opening],
    queryFn: async () => {
      const { data, error } = await supabase.rpc('report_summary', { p_from: from, p_to: to, ...(opening ? { p_opening: opening } : {}) })
      if (error) throw new Error(error.message)
      return data as unknown as Report
    },
  })

  const r = report.data
  const periodLabel = `du ${new Date(from).toLocaleDateString('fr-FR', { day: 'numeric', month: 'short', year: 'numeric' })} au ${new Date(to).toLocaleDateString('fr-FR', { day: 'numeric', month: 'short', year: 'numeric' })}`

  function exportCsv() {
    if (!r) return
    const rows: (string | number | null)[][] = [
      ['Rapport Profiler', periodLabel],
      [],
      ['Candidatures', r.applications], ['Embauches', r.hires], ["Délai moyen d'embauche (jours)", r.avg_days_to_hire], ['En cours', r.in_pipeline], ['Refusées', r.rejected],
      [],
      ["Étape de l'entonnoir", "Candidats l'ayant atteinte", '% des candidatures'],
      ...r.funnel.map((f) => [STAGE_LABELS[f.stage], f.count, pct(f.count, r.applications)]),
      [],
      ['Domaine', 'Candidatures', 'Embauches'],
      ...r.by_domain.map((s) => [s.domain, s.count, s.hired]),
      [],
      ["Canal d'origine", 'Candidatures', 'Embauches'],
      ...r.by_source.map((s) => [sourceLabel(s.source), s.count, s.hired]),
      [],
      ['Offre', 'Code', 'Statut', 'Candidatures', 'En cours', 'Entretien et +', 'Embauchés', 'Refusés'],
      ...r.by_opening.map((o) => [o.title, o.code, OPENING_STATUS[o.status].label, o.total, o.active, o.interviewed, o.hired, o.rejected]),
      [],
      ['Semaine du', 'Candidatures'],
      ...r.by_week.map((w) => [w.week, w.count]),
      [],
      ['Entretiens', r.interviews.total], ['Compte rendu fait', r.interviews.completed], ['Encore planifiés', r.interviews.scheduled], ['Annulés', r.interviews.cancelled],
      ['À embaucher', r.interviews.hire], ['À revoir', r.interviews.maybe], ['Ne pas embaucher', r.interviews.no_hire],
    ]
    downloadCsv(`rapport-profiler-${from}-au-${to}.csv`, rows)
  }

  return (
    <>
      <PageHeader
        title="Rapports"
        description="Où en est votre recrutement : volume, conversion, domaines et délais."
        actions={<Button variant="secondary" onClick={exportCsv} disabled={!r}><Download className="size-4" />Exporter (CSV)</Button>}
      />

      {/* filters: one row above the charts */}
      <div className="mb-6 flex flex-wrap items-end gap-2">
        <div className="flex rounded-lg bg-slate-100 p-1" role="group" aria-label="Période">
          {PRESETS.map((p) => (
            <button
              key={p.id}
              onClick={() => set({ range: p.id === '90' ? null : p.id, from: null, to: null })}
              className={cn('rounded-md px-3 py-1.5 text-sm font-medium', preset === p.id ? 'bg-white text-slate-900' : 'text-slate-600 hover:text-slate-900')}
            >
              {p.label}
            </button>
          ))}
        </div>
        <Input type="date" className="w-40" value={from} max={to} onChange={(e) => set({ range: 'custom', from: e.target.value, to })} aria-label="Du" />
        <Input type="date" className="w-40" value={to} min={from} onChange={(e) => set({ range: 'custom', from, to: e.target.value })} aria-label="Au" />
        <Select className="w-64" value={opening} onChange={(e) => set({ opening: e.target.value })} aria-label="Offre">
          <option value="">Toutes les offres</option>
          {(openings.data ?? []).map((o) => <option key={o.id} value={o.id}>{o.code} · {o.title}</option>)}
        </Select>
      </div>

      {report.error && <Alert onRetry={() => report.refetch()}>{report.error.message}</Alert>}
      {report.isLoading && <Card><SkeletonRows /></Card>}

      {r && (
        <div className={cn('space-y-6 transition-opacity', report.isFetching && 'opacity-60')}>
          <p className="-mt-3 text-xs text-slate-500">{periodLabel}</p>

          <div className="grid grid-cols-2 gap-3 lg:grid-cols-5">
            <Tile label="Candidatures" value={r.applications} />
            <Tile label="Embauches" value={r.hires} hint={r.applications ? `${pct(r.hires, r.applications)} des candidatures` : undefined} />
            <Tile label="Délai moyen d'embauche" value={r.avg_days_to_hire === null ? '–' : `${String(r.avg_days_to_hire).replace('.', ',')} j`} hint="De la candidature à l'embauche" />
            <Tile label="Encore en cours" value={r.in_pipeline} />
            <Tile label="Refusées" value={r.rejected} />
          </div>

          <div className="grid gap-6 lg:grid-cols-2">
            <Card className="p-5">
              <h2 className="text-sm font-semibold">Entonnoir de recrutement</h2>
              <p className="mb-3 text-xs text-slate-500">Candidats ayant atteint chaque étape (candidatures de la période)</p>
              <BarList
                label="Entonnoir de recrutement"
                rows={r.funnel.map((f) => ({ label: STAGE_LABELS[f.stage], value: f.count, note: `${pct(f.count, r.applications)} des candidatures` }))}
                suffix={(row) => <span className="text-xs text-slate-500">{pct(row.value, r.applications)}</span>}
              />
              <TableView head={['Étape', 'Atteinte par', '% des candidatures']} rows={r.funnel.map((f) => [STAGE_LABELS[f.stage], f.count, pct(f.count, r.applications)])} />
            </Card>

            <Card className="p-5">
              <h2 className="text-sm font-semibold">Candidatures par semaine</h2>
              <p className="mb-3 text-xs text-slate-500">Nouvelles candidatures reçues</p>
              <ColumnChart
                label="Candidatures par semaine"
                points={r.by_week.map((w, i, all) => {
                  const d = new Date(`${w.week}T00:00:00`)
                  const prev = i ? new Date(`${all[i - 1].week}T00:00:00`) : null
                  const newMonth = !prev || prev.getMonth() !== d.getMonth()
                  return {
                    label: `Semaine du ${d.toLocaleDateString('fr-FR', { day: 'numeric', month: 'short' })}`,
                    // month name once, under the first week of each month
                    short: newMonth ? d.toLocaleDateString('fr-FR', { month: 'short' }) : '',
                    value: w.count,
                  }
                })}
              />
              <TableView head={['Semaine du', 'Candidatures']} rows={r.by_week.map((w) => [w.week, w.count])} />
            </Card>

            <Card className="p-5">
              <h2 className="text-sm font-semibold">Domaines</h2>
              <p className="mb-3 text-xs text-slate-500">Candidatures par domaine, et embauches</p>
              {r.by_domain.length ? (
                <>
                  <BarList
                    label="Candidatures par domaine"
                    color={SERIES.s1}
                    rows={r.by_domain.map((s) => ({ label: s.domain, value: s.count, note: `${s.hired} embauche(s)` }))}
                    suffix={(row) => {
                      const hired = r.by_domain.find((s) => s.domain === row.label)?.hired ?? 0
                      return hired ? <Badge tone="green">{hired} embauche{hired > 1 ? 's' : ''}</Badge> : null
                    }}
                  />
                  <TableView head={['Domaine', 'Candidatures', 'Embauches']} rows={r.by_domain.map((s) => [s.domain, s.count, s.hired])} />
                </>
              ) : (
                <p className="py-6 text-center text-sm text-slate-500">Aucune candidature sur cette période.</p>
              )}
            </Card>

            <Card className="p-5">
              <h2 className="text-sm font-semibold">Canaux d’origine</h2>
              <p className="mb-3 text-xs text-slate-500">D’où viennent les candidatures : page carrières, réseaux sociaux (liens partagés), saisie manuelle…</p>
              {r.by_source.length ? (
                <>
                  <BarList
                    label="Candidatures par canal"
                    color={SERIES.s1}
                    rows={r.by_source.map((s) => ({ label: sourceLabel(s.source), value: s.count, note: `${s.hired} embauche(s)` }))}
                    suffix={(row) => {
                      const hired = r.by_source.find((s) => sourceLabel(s.source) === row.label)?.hired ?? 0
                      return hired ? <Badge tone="green">{hired} embauche{hired > 1 ? 's' : ''}</Badge> : null
                    }}
                  />
                  <TableView head={['Canal', 'Candidatures', 'Embauches']} rows={r.by_source.map((s) => [sourceLabel(s.source), s.count, s.hired])} />
                </>
              ) : (
                <p className="py-6 text-center text-sm text-slate-500">Aucune candidature sur cette période.</p>
              )}
            </Card>

            <Card className="p-5">
              <h2 className="text-sm font-semibold">Entretiens</h2>
              <p className="mb-3 text-xs text-slate-500">{r.interviews.total} entretien(s) prévu(s) sur la période</p>
              <SegmentedBar
                label="Entretiens par statut"
                parts={[
                  { label: 'Compte rendu fait', value: r.interviews.completed, color: SERIES.s1 },
                  { label: 'Encore planifiés', value: r.interviews.scheduled, color: SERIES.s3 },
                  { label: 'Annulés', value: r.interviews.cancelled, color: SERIES.s2 },
                ]}
              />
              <div className="mt-5 grid grid-cols-3 gap-3 text-center">
                <Decision label="À embaucher" value={r.interviews.hire} tone="green" />
                <Decision label="À revoir" value={r.interviews.maybe} tone="amber" />
                <Decision label="Ne pas embaucher" value={r.interviews.no_hire} tone="red" />
              </div>
              <TableView
                head={['Entretiens', 'Nombre']}
                rows={[['Compte rendu fait', r.interviews.completed], ['Encore planifiés', r.interviews.scheduled], ['Annulés', r.interviews.cancelled],
                       ['À embaucher', r.interviews.hire], ['À revoir', r.interviews.maybe], ['Ne pas embaucher', r.interviews.no_hire]]}
              />
            </Card>
          </div>

          <Card>
            <div className="border-b border-slate-100 px-5 py-3">
              <h2 className="text-sm font-semibold">Par offre</h2>
              <p className="text-xs text-slate-500">Candidatures reçues sur la période, selon leur étape actuelle</p>
            </div>
            {r.by_opening.length ? (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-sm">
                  <thead className="text-xs uppercase tracking-wide text-slate-500">
                    <tr>
                      <th className="px-5 py-2.5 font-medium">Offre</th>
                      <th className="px-3 py-2.5 text-right font-medium">Candidatures</th>
                      <th className="px-3 py-2.5 text-right font-medium">En cours</th>
                      <th className="px-3 py-2.5 text-right font-medium">Entretien et +</th>
                      <th className="px-3 py-2.5 text-right font-medium">Embauchés</th>
                      <th className="px-5 py-2.5 text-right font-medium">Refusés</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {r.by_opening.map((o) => (
                      <tr key={o.opening_id} className="hover:bg-slate-50">
                        <td className="px-5 py-2.5">
                          <Link to={`/openings/${o.opening_id}`} className="font-medium text-slate-900 hover:text-brand-700 hover:underline">{o.title}</Link>
                          <span className="ml-2 font-mono text-xs text-slate-500">{o.code}</span>
                          <span className="ml-2"><Badge tone={OPENING_STATUS[o.status].tone}>{OPENING_STATUS[o.status].label}</Badge></span>
                        </td>
                        <td className="px-3 py-2.5 text-right tabular-nums">{o.total}</td>
                        <td className="px-3 py-2.5 text-right tabular-nums">{o.active}</td>
                        <td className="px-3 py-2.5 text-right tabular-nums">{o.interviewed}</td>
                        <td className="px-3 py-2.5 text-right tabular-nums">{o.hired}</td>
                        <td className="px-5 py-2.5 text-right tabular-nums">{o.rejected}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : (
              <p className="px-5 py-6 text-sm text-slate-500">Aucune offre avec des candidatures sur cette période.</p>
            )}
          </Card>
        </div>
      )}
    </>
  )
}

function Tile({ label, value, hint }: { label: string; value: number | string; hint?: string }) {
  return (
    <Card className="p-4">
      <p className="text-xs text-slate-500">{label}</p>
      <p className="mt-1 text-2xl font-semibold tabular-nums text-slate-900">{typeof value === 'number' ? value.toLocaleString('fr-FR') : value}</p>
      {hint && <p className="mt-0.5 text-xs text-slate-500">{hint}</p>}
    </Card>
  )
}

function Decision({ label, value, tone }: { label: string; value: number; tone: 'green' | 'amber' | 'red' }) {
  return (
    <div className="rounded-lg border border-slate-200 p-3">
      <p className="text-xl font-semibold tabular-nums text-slate-900">{value}</p>
      <Badge tone={tone}>{label}</Badge>
    </div>
  )
}
