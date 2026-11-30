import { useEffect, useMemo, useState } from 'react'
import { Link, useSearchParams } from 'react-router'
import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { ChevronLeft, ChevronRight, Paperclip, Plus, Search, Users, X } from 'lucide-react'
import { supabase } from '@/lib/supabase'
import { cn, formatDate, unwrap } from '@/lib/utils'
import { STAGE_LABELS } from '@/lib/constants'
import { Constants } from '@/lib/database.types'
import { ACTIVE_STAGES, STAGE_TONES, initials, invalidateApplications, useMoveStage, type Stage } from '@/lib/applications'
import { Alert, Avatar, Badge, Button, Card, EmptyState, Input, PageHeader, Select, SkeletonRows, Stars } from '@/components/ui'
import { CandidateDrawer } from './CandidateDrawer'
import { MoveToOpeningDialog } from '@/components/MoveToOpening'
import { ScoreBadge } from '@/components/Score'
import { DomainPicker } from '@/components/DomainPicker'
import { domainLabel } from '@/lib/domains'
import { commonTargets, reasonLabel } from '@/lib/workflow'
import { Can, useRole } from '@/lib/auth'

const PAGE_SIZE = 25

type StageFilter = 'active' | 'all' | Stage

/** Strip characters that have meaning inside a PostgREST or() filter. */
const sanitize = (s: string) => s.replace(/[,()*%\\]/g, ' ').trim()

function stagesFor(f: StageFilter): Stage[] | null {
  if (f === 'all') return null
  if (f === 'active') return ACTIVE_STAGES
  return [f]
}

export function ApplicationsPage() {
  const [params, setParams] = useSearchParams()
  const stage = (params.get('stage') ?? 'active') as StageFilter
  const opening = params.get('opening') ?? ''
  const domain = params.get('domain') ?? ''
  const subdomain = params.get('subdomain') ?? ''
  const minRating = Number(params.get('rating') ?? 0)
  const minScore = Number(params.get('score') ?? 0)
  const hideKnockouts = params.get('ko') === 'hide'
  // ranking by match score is the natural order inside one opening
  const sort = (params.get('sort') ?? (opening ? 'score' : 'recent')) as 'score' | 'recent'
  const page = Math.max(1, Number(params.get('page') ?? 1))
  const q = params.get('q') ?? ''
  const openId = params.get('application')

  const [search, setSearch] = useState(q)
  const [selected, setSelected] = useState<Set<string>>(new Set())
  const [movingToOpening, setMovingToOpening] = useState(false)
  const qc = useQueryClient()
  const move = useMoveStage()
  const { canEdit } = useRole()

  function update(changes: Record<string, string | null>, resetPage = true) {
    const next = new URLSearchParams(params)
    for (const [k, v] of Object.entries(changes)) {
      if (v === null || v === '') next.delete(k)
      else next.set(k, v)
    }
    if (resetPage && !('page' in changes)) next.delete('page')
    setParams(next, { replace: true })
  }

  // debounce search box → URL
  useEffect(() => {
    const t = setTimeout(() => { if (search !== q) update({ q: search || null }) }, 300)
    return () => clearTimeout(t)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [search])

  // clear the selection whenever the result set changes
  const filterKey = `${stage}|${opening}|${domain}|${subdomain}|${minRating}|${minScore}|${hideKnockouts}|${sort}|${q}|${page}`
  useEffect(() => setSelected(new Set()), [filterKey])

  const openings = useQuery({
    queryKey: ['openings', 'options'],
    queryFn: async () => unwrap(await supabase.from('openings').select('id, title, code').order('created_at', { ascending: false })),
  })

  const counts = useQuery({
    queryKey: ['stage-counts', opening],
    queryFn: async () => {
      const rows = opening
        ? unwrap(await supabase.from('opening_pipeline_counts').select('stage, total').eq('opening_id', opening))
        : unwrap(await supabase.from('pipeline_stage_counts').select('stage, total'))
      return Object.fromEntries(rows.map((r) => [r.stage, r.total ?? 0])) as Partial<Record<Stage, number>>
    },
  })

  const list = useQuery({
    queryKey: ['applications', filterKey],
    placeholderData: keepPreviousData,
    queryFn: async () => {
      let query = supabase
        .from('applications')
        .select('*', { count: 'exact' })
      query = sort === 'score'
        ? query.order('knockout').order('score', { ascending: false, nullsFirst: false }).order('created_at', { ascending: false })
        : query.order('created_at', { ascending: false })
      query = query.range((page - 1) * PAGE_SIZE, page * PAGE_SIZE - 1)
      const st = stagesFor(stage)
      if (st) query = query.in('stage', st)
      if (opening) query = query.eq('opening_id', opening)
      if (domain) query = query.eq('domain', domain)
      if (subdomain) query = query.eq('subdomain', subdomain)
      if (minRating) query = query.gte('rating', minRating)
      if (minScore) query = query.gte('score', minScore)
      if (hideKnockouts) query = query.eq('knockout', false)
      const needle = sanitize(q)
      if (needle) query = query.or(`full_name.ilike.%${needle}%,email.ilike.%${needle}%,opening_title.ilike.%${needle}%,city.ilike.%${needle}%`)
      const { data, count, error } = await query
      if (error) throw new Error(error.message)
      return { rows: data, total: count ?? 0 }
    },
  })

  const rate = useMutation({
    mutationFn: async ({ id, rating }: { id: string; rating: number }) =>
      unwrap(await supabase.from('opening_applicants').update({ rating }).eq('id', id)),
    onSuccess: () => invalidateApplications(qc),
  })

  const rows = list.data?.rows ?? []
  // Actions groupées : seulement les étapes autorisées pour TOUTE la sélection (l'embauche se fait une par une).
  const selectedRows = rows.filter((r) => selected.has(r.id!))
  const bulkTargets = commonTargets(selectedRows.map((r) => r.stage!)).filter((s) => s !== 'hired')
  const total = list.data?.total ?? 0
  const pages = Math.max(1, Math.ceil(total / PAGE_SIZE))
  const allChecked = rows.length > 0 && rows.every((r) => selected.has(r.id!))
  const countOf = (f: StageFilter) => {
    const c: Partial<Record<Stage, number>> = counts.data ?? {}
    const st: readonly Stage[] = stagesFor(f) ?? Constants.public.Enums.applicant_stage
    return st.reduce((sum, s) => sum + (c[s] ?? 0), 0)
  }
  const tabs: StageFilter[] = ['active', ...Constants.public.Enums.applicant_stage, 'all']
  const filtersActive = !!(opening || domain || minRating || minScore || hideKnockouts || q)
  const ids = useMemo(() => rows.map((r) => r.id!), [rows])

  function toggle(id: string) {
    setSelected((prev) => {
      const next = new Set(prev)
      if (next.has(id)) next.delete(id)
      else next.add(id)
      return next
    })
  }

  return (
    <>
      <PageHeader
        title="Candidatures"
        description="Tous les candidats de vos offres et de votre vivier."
        actions={<Can edit><Link to="/applications/new"><Button><Plus className="size-4" />Ajouter un candidat</Button></Link></Can>}
      />

      {/* stage tabs */}
      <nav className="-mx-1 mb-4 flex gap-1 overflow-x-auto px-1 pb-1" aria-label="Filtrer par étape">
        {tabs.map((t) => (
          <button
            key={t}
            onClick={() => update({ stage: t === 'active' ? null : t })}
            className={cn(
              'shrink-0 rounded-lg px-3 py-1.5 text-sm font-medium transition-colors',
              stage === t ? 'bg-brand-600 text-white' : 'bg-white text-slate-600 ring-1 ring-slate-200 hover:text-slate-900',
            )}
          >
            {t === 'active' ? 'En cours' : t === 'all' ? 'Toutes' : STAGE_LABELS[t]}
            <span className={cn('ml-1.5 text-xs tabular-nums', stage === t ? 'text-brand-100' : 'text-slate-500')}>{countOf(t)}</span>
          </button>
        ))}
      </nav>

      {/* filters */}
      <div className="mb-4 flex flex-wrap gap-2 [&>select]:w-auto">
        <div className="relative min-w-64 flex-1">
          <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-slate-500" />
          <Input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Rechercher un nom, e-mail, ville ou poste" className="pl-9" aria-label="Rechercher une candidature" />
        </div>
        <Select value={opening} onChange={(e) => update({ opening: e.target.value })} aria-label="Offre" className="max-w-72">
          <option value="">Toutes les offres</option>
          {(openings.data ?? []).map((o) => <option key={o.id} value={o.id}>{o.code} · {o.title}</option>)}
        </Select>
        <DomainPicker
          className="w-64"
          value={{ domain, subdomain }}
          onChange={(v) => update({ domain: v.domain || null, subdomain: v.subdomain || null })}
          emptyLabel="Tous les domaines"
        />
        <Select value={String(minRating)} onChange={(e) => update({ rating: e.target.value === '0' ? null : e.target.value })} aria-label="Note minimale">
          <option value="0">Toute appréciation</option>
          {[1, 2, 3, 4, 5].map((n) => <option key={n} value={n}>{'★'.repeat(n)}{n < 5 ? ' et plus' : ''}</option>)}
        </Select>
        <Select value={hideKnockouts ? 'hide' : String(minScore)} onChange={(e) => {
          const v = e.target.value
          update(v === 'hide' ? { ko: 'hide', score: null } : { ko: null, score: v === '0' ? null : v })
        }} aria-label="Note de correspondance">
          <option value="0">Toutes les notes /100</option>
          <option value="75">Très proches (75+)</option>
          <option value="50">50 et plus</option>
          <option value="hide">Masquer les éliminés</option>
        </Select>
        <Select value={sort} onChange={(e) => update({ sort: e.target.value })} aria-label="Trier">
          <option value="score">Meilleure note d'abord</option>
          <option value="recent">Plus récentes d'abord</option>
        </Select>
        {filtersActive && (
          <Button variant="ghost" onClick={() => { setSearch(''); update({ opening: null, domain: null, subdomain: null, rating: null, score: null, ko: null, q: null }) }}>
            <X className="size-4" />Effacer
          </Button>
        )}
      </div>

      {(list.error || move.error || rate.error) && <div className="mb-4"><Alert onRetry={list.error ? () => list.refetch() : undefined}>{(list.error ?? move.error ?? rate.error)!.message}</Alert></div>}

      {/* bulk bar */}
      {selected.size > 0 && (
        <div className="sticky top-0 z-10 mb-3 flex flex-wrap items-center gap-2 rounded-lg bg-slate-900 px-4 py-2.5 text-sm text-white">
          <span className="font-medium">{selected.size} sélectionné{selected.size > 1 ? 's' : ''}</span>
          <span className="mx-1 text-slate-500">·</span>
          <span className="text-slate-300">{bulkTargets.length ? 'Passer à' : 'Aucune étape commune à cette sélection'}</span>
          {bulkTargets.map((s) => (
            <button
              key={s}
              disabled={move.isPending}
              onClick={() => move.mutate({ ids: [...selected], stage: s }, { onSuccess: () => setSelected(new Set()) })}
              className="rounded-md bg-white/10 px-2.5 py-1 text-xs font-medium hover:bg-white/20 disabled:opacity-50"
            >
              {STAGE_LABELS[s]}
            </button>
          ))}
          <span className="mx-1 text-slate-500">·</span>
          <button
            onClick={() => setMovingToOpening(true)}
            className="rounded-md bg-white px-2.5 py-1 text-xs font-medium text-slate-900 hover:bg-slate-100"
          >
            {selectedRows.every((r) => r.stage === 'talentpool') ? 'Réactiver sur une offre…' : 'Déplacer vers une offre…'}
          </button>
          <button onClick={() => setSelected(new Set())} className="ml-auto rounded-md p-1 text-slate-300 hover:bg-white/10" aria-label="Effacer la sélection">
            <X className="size-4" />
          </button>
        </div>
      )}

      <Card>
        {list.isLoading ? (
          <SkeletonRows />
        ) : !rows.length ? (
          <EmptyState
            icon={<Users className="size-5" />}
            title={q ? `Aucun résultat pour « ${q} »` : filtersActive ? 'Aucun candidat ne correspond à ces filtres' : 'Aucun candidat pour le moment'}
            description={q
              ? `Vérifiez l'orthographe ou cherchez un seul mot (nom, ville, e-mail)${stage !== 'all' ? ', ou élargissez la recherche à toutes les étapes' : ''}.`
              : filtersActive ? 'Retirez un filtre pour voir plus de candidats.' : 'Ajoutez un candidat manuellement, ou partagez une offre pour recevoir des candidatures.'}
            action={filtersActive ? (
              <div className="flex flex-wrap justify-center gap-2">
                {q.trim().includes(' ') && (
                  <Button size="sm" variant="secondary" onClick={() => { const w = q.trim().split(/\s+/)[0]; setSearch(w); update({ q: w }) }}>
                    Chercher « {q.trim().split(/\s+/)[0]} »
                  </Button>
                )}
                {q && stage !== 'all' && <Button size="sm" variant="secondary" onClick={() => update({ stage: 'all' })}>Chercher dans toutes les étapes</Button>}
                <Button size="sm" variant="ghost" onClick={() => { setSearch(''); update({ opening: null, domain: null, subdomain: null, rating: null, score: null, ko: null, q: null }) }}>Effacer les filtres</Button>
              </div>
            ) : canEdit ? <Link to="/applications/new"><Button size="sm"><Plus className="size-4" />Ajouter un candidat</Button></Link> : undefined}
          />
        ) : (
          <div className={cn('overflow-x-auto transition-opacity', list.isFetching && 'opacity-60')}>
            <table className="w-full text-left text-sm">
              <thead className="border-b border-slate-200 text-xs uppercase tracking-wide text-slate-500">
                <tr>
                  <th className={cn('w-10 px-4 py-3', !canEdit && 'hidden')}>
                    <input
                      type="checkbox"
                      className="size-4 accent-brand-600"
                      checked={allChecked}
                      onChange={() => setSelected(allChecked ? new Set() : new Set(ids))}
                      aria-label="Tout sélectionner sur cette page"
                    />
                  </th>
                  <th className="px-3 py-3 font-medium">Candidat</th>
                  <th className={cn('px-3 py-3 font-medium', opening && 'hidden')}>Offre</th>
                  <th className="px-3 py-3 font-medium" title="Note selon les critères de l'offre">Note /100</th>
                  <th className="px-3 py-3 font-medium">Étape</th>
                  <th className="px-3 py-3 font-medium">Appréciation</th>
                  <th className="px-3 py-3 text-right font-medium">Reçue le</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {rows.map((r) => (
                  <tr
                    key={r.id}
                    onClick={() => update({ application: r.id }, false)}
                    className={cn('cursor-pointer hover:bg-slate-50', selected.has(r.id!) && 'bg-brand-50/60', openId === r.id && 'bg-brand-50')}
                  >
                    <td className={cn('px-4 py-3', !canEdit && 'hidden')} onClick={(e) => e.stopPropagation()}>
                      <input type="checkbox" className="size-4 accent-brand-600" checked={selected.has(r.id!)} onChange={() => toggle(r.id!)} aria-label={`Sélectionner ${r.full_name}`} />
                    </td>
                    <td className="px-3 py-3">
                      <div className="flex items-center gap-3">
                        <Avatar text={initials(r.first_name, r.last_name)} />
                        <div className="min-w-0 max-w-56">
                          <p className="flex items-center gap-1.5 font-medium text-slate-900">
                            <span className="truncate">{r.full_name}</span>
                            {r.already_hired && <span className="shrink-0"><Badge tone="green">Déjà embauché</Badge></span>}
                            {r.resume_path && <Paperclip className="size-3 shrink-0 text-slate-500" aria-label="CV joint" />}
                          </p>
                          <p className="truncate text-xs text-slate-500">{r.email}{r.city ? ` · ${r.city}` : ''}</p>
                        </div>
                      </div>
                    </td>
                    <td className={cn('px-3 py-3', opening && 'hidden')}>
                      {r.opening_id ? (
                        <>
                          <p className="max-w-52 truncate text-slate-800">{r.opening_title}</p>
                          <p className="max-w-52 truncate text-xs text-slate-500" title={domainLabel({ domain: r.domain ?? '', subdomain: r.subdomain ?? '' })}>
                            <span className="font-mono">{r.opening_code}</span>{r.domain && <> · {r.subdomain || r.domain}</>}
                          </p>
                        </>
                      ) : (
                        <>
                          <p className="text-slate-500">Aucune offre</p>
                          {r.domain && <p className="max-w-52 truncate text-xs text-slate-500">{r.subdomain || r.domain}</p>}
                        </>
                      )}
                    </td>
                    <td className="whitespace-nowrap px-3 py-3"><ScoreBadge score={r.score} knockout={r.knockout} /></td>
                    <td className="px-3 py-3">
                      <Badge tone={STAGE_TONES[r.stage!]}>{STAGE_LABELS[r.stage!]}</Badge>
                      {r.stage === 'rejected' && r.stage_reason && <p className="mt-0.5 max-w-32 truncate text-[11px] text-slate-600">{reasonLabel(r.stage_reason)}</p>}
                    </td>
                    <td className="px-3 py-3" onClick={(e) => e.stopPropagation()}>
                      <Stars value={r.rating ?? 0} onChange={canEdit ? (rating) => rate.mutate({ id: r.id!, rating }) : undefined} disabled={rate.isPending} />
                    </td>
                    
                    <td className="whitespace-nowrap px-3 py-3 text-right text-xs text-slate-500">{formatDate(r.created_at!)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        {total > PAGE_SIZE && (
          <div className="flex items-center justify-between border-t border-slate-200 px-4 py-3 text-sm text-slate-600">
            <span>
              {(page - 1) * PAGE_SIZE + 1}–{Math.min(page * PAGE_SIZE, total)} sur {total}
            </span>
            <div className="flex gap-1">
              <Button size="sm" variant="secondary" disabled={page <= 1} onClick={() => update({ page: String(page - 1) }, false)} aria-label="Page précédente">
                <ChevronLeft className="size-4" />
              </Button>
              <Button size="sm" variant="secondary" disabled={page >= pages} onClick={() => update({ page: String(page + 1) }, false)} aria-label="Page suivante">
                <ChevronRight className="size-4" />
              </Button>
            </div>
          </div>
        )}
      </Card>

      {movingToOpening && (
        <MoveToOpeningDialog
          applicationIds={[...selected]}
          label={`${selected.size} candidat${selected.size > 1 ? 's' : ''} sélectionné${selected.size > 1 ? 's' : ''} ${selected.size > 1 ? 'seront déplacés' : 'sera déplacé'} vers l'offre choisie.`}
          excludeOpeningId={opening || null}
          onClose={() => setMovingToOpening(false)}
          onMoved={() => setSelected(new Set())}
        />
      )}
      {openId && <CandidateDrawer applicationId={openId} onClose={() => update({ application: null }, false)} onOpen={(id) => update({ application: id }, false)} />}
    </>
  )
}
