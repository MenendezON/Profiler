import { useState, type KeyboardEvent } from 'react'
import { Link, useNavigate, useParams, useSearchParams } from 'react-router'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Archive, Briefcase, FileText, Building2, ClipboardList, ExternalLink, FolderOpen, Gauge, Globe, MapPin, Paperclip, Pencil, Plus, Share2, Trash2, UserPlus, Users } from 'lucide-react'
import { supabase } from '@/lib/supabase'
import { cn, formatDate, unwrap } from '@/lib/utils'
import { type Enums } from '@/lib/database.types'
import { EDITABLE_OPENING_STATUSES, OPENING_STATUS, STAGE_LABELS, questionTypeLabel } from '@/lib/constants'
import { Alert, Avatar, Badge, Button, Card, EmptyState, ErrorState, PageHeader, PageSkeleton, SkeletonRows, Stars } from '@/components/ui'
import { STAGE_TONES, initials, type Stage } from '@/lib/applications'
import { CandidateDrawer } from '../applications/CandidateDrawer'
import { TalentPoolPicker } from '@/components/MoveToOpening'
import { notify } from '@/components/Toaster'
import { CloseOpeningDialog } from '@/components/CloseOpeningDialog'
import { ShareOpeningDialog } from '@/components/ShareOpeningDialog'
import { BackTo } from '../settings/LocationsPages'
import { CopyField } from '@/components/CopyField'
import { Can, useProfile, useRole } from '@/lib/auth'
import { jobUrl } from '@/lib/careers'
import { OPENINGS_KEY } from './OpeningsListPage'
import { ScoreBadge } from '@/components/Score'
import { SCORE_BANDS } from '@/lib/scoring'
import { domainLabel } from '@/lib/domains'
import { JobDescription } from '@/components/JobDescription'

// Talent pool is company-wide (card on the right), so the opening's pipeline shows the six hiring stages.
const PIPELINE_STAGES: Stage[] = ['new', 'shortlisted', 'interviewed', 'offered', 'hired', 'rejected']

type Tab = 'offre' | 'candidats'
const TABS: { key: Tab; label: string; icon: typeof Users }[] = [
  { key: 'offre', label: "Offre d'emploi", icon: FileText },
  { key: 'candidats', label: 'Candidats', icon: Users },
]

export function OpeningDetailPage() {
  const { id } = useParams()
  const navigate = useNavigate()
  const qc = useQueryClient()
  const key = [...OPENINGS_KEY, 'detail', id]
  const { data: profile } = useProfile()
  const { canEdit } = useRole()
  const [params, setParams] = useSearchParams()
  const openId = params.get('application')
  const [stageFilter, setStageFilter] = useState<Stage | 'all'>('all')
  const [picking, setPicking] = useState(false)
  const [closing, setClosing] = useState(false)
  const [sharing, setSharing] = useState<null | 'manual' | 'published'>(null)
  const [sort, setSort] = useState<'score' | 'recent'>('score')
  // Onglet actif dans l'URL (?onglet=candidats) : lien partageable, retour arrière conservé.
  // Ouvrir une candidature (?application=…) affiche directement l'onglet Candidats.
  const tab: Tab = (params.get('onglet') as Tab | null) ?? (params.get('application') ? 'candidats' : 'offre')
  const setTab = (t: Tab) => {
    const next = new URLSearchParams(params)
    if (t === 'offre' && !params.get('application')) next.delete('onglet')
    else next.set('onglet', t)
    setParams(next, { replace: true })
  }
  const onTabKey = (e: KeyboardEvent) => {
    if (e.key !== 'ArrowRight' && e.key !== 'ArrowLeft') return
    const t: Tab = tab === 'offre' ? 'candidats' : 'offre'
    setTab(t)
    document.getElementById(`tab-${t}`)?.focus()
  }
  const setApplication = (appId: string | null) => {
    const next = new URLSearchParams(params)
    if (appId) next.set('application', appId)
    else next.delete('application')
    setParams(next, { replace: true })
  }

  const candidates = useQuery({
    queryKey: ['opening-candidates', id],
    queryFn: async () => unwrap(await supabase.from('applications').select('*').eq('opening_id', id!).order('created_at', { ascending: false })),
  })

  // company-wide talent pool (distinct candidates)
  const pool = useQuery({
    queryKey: ['talent-pool', 'count'],
    queryFn: async () => new Set(unwrap(await supabase.from('applications').select('applicant_id').eq('stage', 'talentpool')).map((r) => r.applicant_id)).size,
  })

  const { data: o, isLoading, error, refetch } = useQuery({
    queryKey: key,
    queryFn: async () =>
      unwrap(
        await supabase
          .from('openings')
          .select(`*,
            location:locations(name, address, city, country),
            department:departments(name),
            template:screening_templates(id, name, questions(id, title, type, required, position, ideal_answer, knockout)),
            author:profiles(first_name, last_name)`)
          .eq('id', id!)
          .single(),
      ),
  })

  const pipeline = useQuery({
    queryKey: ['opening-pipeline', id],
    queryFn: async () => unwrap(await supabase.from('opening_pipeline_counts').select('stage, total').eq('opening_id', id!)) ?? [],
  })

  const invalidateLists = () => {
    qc.invalidateQueries({ queryKey: OPENINGS_KEY })
    qc.invalidateQueries({ queryKey: ['opening-status-counts'] })
    qc.invalidateQueries({ queryKey: ['dashboard-stats'] })
  }

  const setStatus = useMutation({
    mutationFn: async (status: Enums<'opening_status'>) => unwrap(await supabase.from('openings').update({ status }).eq('id', id!)),
    onSuccess: (_d, status) => {
      invalidateLists()
      if (status === 'published') {
        notify({ tone: 'celebrate', title: 'Offre publiée !', description: 'Elle est en ligne sur votre page carrières. Partagez-la sur vos réseaux pour recevoir vos premières candidatures.' })
        setSharing('published')
      }
      else notify({ title: `Statut mis à jour : ${OPENING_STATUS[status]?.label ?? status}` })
    },
  })

  const remove = useMutation({
    mutationFn: async () => unwrap(await supabase.from('openings').delete().eq('id', id!)),
    onSuccess: () => { invalidateLists(); navigate('/openings') },
  })

  if (isLoading) return <PageSkeleton />
  if (error) return <Card><ErrorState message={error.message} onRetry={() => refetch()} action={<Link to="/openings"><Button variant="ghost">Toutes les offres</Button></Link>} /></Card>
  if (!o) return <Card><EmptyState icon={<Briefcase className="size-5" />} title="Offre introuvable" description="Elle a peut-être été supprimée, ou le lien est incorrect." action={<Link to="/openings"><Button variant="secondary">Voir toutes les offres</Button></Link>} /></Card>

  const counts = Object.fromEntries((pipeline.data ?? []).map((r) => [r.stage, r.total ?? 0])) as Partial<Record<Enums<'applicant_stage'>, number>>
  const totalApplicants = Object.values(counts).reduce((a, b) => a + (b ?? 0), 0)
  const questions = [...(o.template?.questions ?? [])].sort((a, b) => a.position - b.position)
  const all = candidates.data ?? []
  const visible = all
    .filter((c) => stageFilter === 'all' || c.stage === stageFilter)
    .sort(sort === 'recent'
      ? (a, b) => b.created_at!.localeCompare(a.created_at!)
      // best match first; knockouts and unscored candidates last
      : (a, b) => Number(a.knockout) - Number(b.knockout) || (b.score ?? -1) - (a.score ?? -1) || b.created_at!.localeCompare(a.created_at!))
  const hasCriteria = !!(o.required_skills.length || o.preferred_skills.length || o.min_experience != null || o.preferred_cities.length
    || questions.some((q) => q.ideal_answer != null))
  const scored = all.filter((c) => c.score != null && c.stage !== 'rejected')
  const bandCounts = SCORE_BANDS.map((b, i) => ({
    ...b,
    count: scored.filter((c) => !c.knockout && c.score! >= b.min && (i === 0 || c.score! < SCORE_BANDS[i - 1].min)).length,
  }))
  const knockouts = scored.filter((c) => c.knockout).length
  const st = OPENING_STATUS[o.status]
  const archived = o.status === 'archived'
  const hiredCount = counts.hired ?? 0
  const today = new Date().toISOString().slice(0, 10)
  const deadlinePassed = !!o.closes_at && o.closes_at < today
  const filled = hiredCount >= o.positions
  const activeCount = (counts.new ?? 0) + (counts.shortlisted ?? 0) + (counts.interviewed ?? 0) + (counts.offered ?? 0)
  const showClosing = closing || (params.get('cloture') === '1' && !archived && canEdit)
  const shareable = o.status === 'published' && !deadlinePassed && !filled && !!profile?.company
  const showSharing = shareable && (sharing !== null || params.get('partager') === '1')
  const stopSharing = () => {
    setSharing(null)
    if (params.get('partager')) { const next = new URLSearchParams(params); next.delete('partager'); setParams(next, { replace: true }) }
  }
  const stopClosing = () => {
    setClosing(false)
    if (params.get('cloture')) { const next = new URLSearchParams(params); next.delete('cloture'); setParams(next, { replace: true }) }
  }

  return (
    <>
      <BackTo to="/openings" label="Offres d'emploi" />
      <PageHeader
        title={o.title}
        description={`${o.code} · créée le ${formatDate(o.created_at)}${o.author ? ` par ${o.author.first_name} ${o.author.last_name}` : ''}`}
        actions={
          <Can edit>
            {shareable && <Button variant="secondary" onClick={() => setSharing('manual')}><Share2 className="size-4" />Partager</Button>}
            {!archived && <Link to={`/applications/new?opening=${o.id}`}><Button><UserPlus className="size-4" />Ajouter un candidat</Button></Link>}
            <Link to="/openings/new"><Button variant="secondary"><Plus className="size-4" />Nouvelle offre</Button></Link>
            <Link to="edit"><Button variant="secondary"><Pencil className="size-4" />Modifier</Button></Link>
            <Button
              variant="ghost"
              title="Supprimer l'offre"
              className="text-red-600 hover:bg-red-50"
              loading={remove.isPending}
              onClick={() =>
                confirm(
                  totalApplicants
                    ? `Supprimer « ${o.title} » ? Ses ${totalApplicants} candidature(s) seront retirées de cette offre (les candidats restent dans votre base).`
                    : `Supprimer « ${o.title} » ?`,
                ) && remove.mutate()
              }
            >
              <Trash2 className="size-4" /><span className="sr-only">Supprimer</span>
            </Button>
          </Can>
        }
      />
      {(setStatus.error || remove.error) && <div className="mb-4"><Alert>{(setStatus.error ?? remove.error)!.message}</Alert></div>}

      {archived ? (
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3 rounded-lg border border-slate-300 bg-slate-100 px-4 py-3 text-sm text-slate-800">
          <span className="inline-flex items-center gap-2"><Archive className="size-4" />Offre archivée : recrutement clôturé. Elle reste consultable ici, en lecture seule.</span>
          <Can edit><Button size="sm" variant="secondary" loading={setStatus.isPending} onClick={() => setStatus.mutate('unpublished')}>Désarchiver (brouillon)</Button></Can>
        </div>
      ) : (filled || deadlinePassed) && (
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3 rounded-lg border border-brand-200 bg-brand-50 px-4 py-3 text-sm text-slate-800">
          <span>
            <strong>{filled ? 'Offre pourvue' : 'Date limite dépassée'}</strong>
            {filled ? ` : ${hiredCount} embauché(s) sur ${o.positions} poste(s).` : ` depuis le ${formatDate(o.closes_at!)} : l'offre n'est plus proposée au public.`}
            {activeCount ? ` ${activeCount} candidat(s) encore en cours.` : ''}
          </span>
          <Can edit><Button size="sm" onClick={() => setClosing(true)}><Archive className="size-4" />Clôturer le recrutement</Button></Can>
        </div>
      )}

      <div role="tablist" aria-label="Sections de l'offre" className="mb-6 flex gap-1 border-b border-slate-200">
        {TABS.map((t) => (
          <button key={t.key} id={`tab-${t.key}`} role="tab" type="button" aria-selected={tab === t.key} aria-controls={`panel-${t.key}`}
            tabIndex={tab === t.key ? 0 : -1} onClick={() => setTab(t.key)} onKeyDown={onTabKey}
            className={cn('-mb-px inline-flex items-center gap-2 border-b-2 px-4 py-2.5 text-sm font-medium transition-colors',
              tab === t.key ? 'border-brand-600 text-slate-900' : 'border-transparent text-slate-500 hover:border-slate-300 hover:text-slate-800')}>
            <t.icon className="size-4" />{t.label}
            {t.key === 'candidats' && <span className={cn('rounded-full px-2 py-0.5 text-xs tabular-nums', tab === t.key ? 'bg-brand-50 text-brand-700' : 'bg-slate-100 text-slate-600')}>{all.length}</span>}
          </button>
        ))}
      </div>

      {tab === 'candidats' ? (
      <div id="panel-candidats" role="tabpanel" aria-labelledby="tab-candidats" className="grid gap-6 lg:grid-cols-3">
        <div className="min-w-0 space-y-6 lg:col-span-2">
          <Card className="p-5">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-semibold">Suivi des candidatures</h2>
              <Link to={`/applications?opening=${o.id}&stage=all`} className="inline-flex items-center gap-1 text-xs font-medium text-brand-700 hover:underline">
                Voir dans Candidatures <ExternalLink className="size-3" />
              </Link>
            </div>
            <div className="mt-4 grid grid-cols-3 gap-3 sm:grid-cols-6">
              {PIPELINE_STAGES.map((s) => (
                <button
                  key={s}
                  onClick={() => setStageFilter(stageFilter === s ? 'all' : s)}
                  aria-pressed={stageFilter === s}
                  className={cn(
                    'rounded-lg border p-3 text-center transition-colors',
                    stageFilter === s ? 'border-brand-500 bg-brand-50' : 'border-slate-200 hover:border-brand-300 hover:bg-brand-50/50',
                  )}
                >
                  <p className="text-xl font-semibold tabular-nums">{counts[s] ?? 0}</p>
                  <p className="mt-0.5 text-xs text-slate-500">{STAGE_LABELS[s]}</p>
                </button>
              ))}
            </div>
          </Card>

          <Card>
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 px-5 py-3">
              <h2 className="text-sm font-semibold">
                Candidats{stageFilter !== 'all' && <> · {STAGE_LABELS[stageFilter]}</>}
                <span className="ml-1.5 font-normal text-slate-500">{visible.length}</span>
              </h2>
              <div className="flex items-center gap-2">
                {stageFilter !== 'all' && <Button size="sm" variant="ghost" onClick={() => setStageFilter('all')}>Tout afficher</Button>}
                <div className="flex rounded-lg bg-slate-100 p-0.5 text-xs font-medium" role="group" aria-label="Trier les candidats">
                  {(['score', 'recent'] as const).map((k) => (
                    <button key={k} onClick={() => setSort(k)} aria-pressed={sort === k}
                      className={cn('rounded-md px-2.5 py-1', sort === k ? 'bg-white text-slate-900' : 'text-slate-500 hover:text-slate-800')}>
                      {k === 'score' ? 'Meilleure note' : 'Plus récents'}
                    </button>
                  ))}
                </div>
                <Can edit>
                  <Link to={`/applications/new?opening=${o.id}`}><Button size="sm" variant="secondary"><UserPlus className="size-4" />Ajouter un candidat</Button></Link>
                </Can>
              </div>
            </div>
            {candidates.isLoading ? (
              <SkeletonRows />
            ) : !visible.length ? (
              <EmptyState
                icon={<Users className="size-5" />}
                title={stageFilter === 'all' ? 'Aucun candidat pour le moment' : `Aucun candidat à l'étape « ${STAGE_LABELS[stageFilter]} »`}
                description={stageFilter === 'all' ? 'Ajoutez un candidat, choisissez des profils dans votre vivier ou partagez le lien de candidature.' : 'Choisissez une autre étape ci-dessus.'}
                action={stageFilter === 'all' && canEdit ? (
                  <div className="flex flex-wrap justify-center gap-2">
                    <Link to={`/applications/new?opening=${o.id}`}><Button size="sm"><UserPlus className="size-4" />Ajouter un candidat</Button></Link>
                    <Button size="sm" variant="secondary" onClick={() => setPicking(true)} disabled={archived}><FolderOpen className="size-4" />Ajouter depuis le vivier</Button>
                  </div>
                ) : undefined}
              />
            ) : (
              <ul className="divide-y divide-slate-100">
                {visible.map((c) => (
                  <li key={c.id}>
                    <button onClick={() => setApplication(c.id!)} className={cn('flex w-full items-center gap-3 px-5 py-3 text-left hover:bg-slate-50', openId === c.id && 'bg-brand-50')}>
                      <Avatar text={initials(c.first_name, c.last_name)} />
                      <div className="min-w-0 flex-1">
                        <p className="flex items-center gap-1.5 text-sm font-medium text-slate-900">
                          <span className="truncate">{c.full_name}</span>
                          {c.resume_path && <Paperclip className="size-3 shrink-0 text-slate-500" aria-label="CV joint" />}
                        </p>
                        <p className="truncate text-xs text-slate-500">{c.email}{c.city ? ` · ${c.city}` : ''}</p>
                      </div>
                      <ScoreBadge score={c.score} knockout={c.knockout} className="w-28 shrink-0" />
                      <span className="hidden sm:block"><Stars value={c.rating ?? 0} /></span>
                      <span className="flex w-24 shrink-0"><Badge tone={STAGE_TONES[c.stage!]}>{STAGE_LABELS[c.stage!]}</Badge></span>
                      <span className="hidden w-24 text-right text-xs text-slate-500 md:block">{formatDate(c.created_at!)}</span>
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </Card>
        </div>

        <div className="space-y-6">
          <Card className="p-5">
            <div className="flex items-start gap-3">
              <span className="rounded-lg bg-brand-50 p-2 text-brand-700"><Gauge className="size-5" /></span>
              <div className="min-w-0 flex-1">
                <h2 className="text-sm font-semibold">Notation des candidats</h2>
                {hasCriteria ? (
                  <p className="mt-0.5 text-xs text-slate-500">Candidats actifs par note</p>
                ) : (
                  <p className="mt-0.5 text-sm text-slate-600">Définissez les compétences, l'expérience et les réponses attendues : chaque candidat reçoit une note de 0 à 100.</p>
                )}
              </div>
            </div>
            {hasCriteria && (
              <>
                <div className="mt-4 grid grid-cols-4 gap-2 text-center">
                  {bandCounts.map((b) => (
                    <div key={b.label} className="rounded-lg bg-slate-50 px-1 py-2">
                      <p className="text-lg font-semibold tabular-nums">{b.count}</p>
                      <p className="text-[11px] leading-tight text-slate-500">{b.short}<br />{b.min ? `${b.min}+` : `< ${SCORE_BANDS[1].min}`}</p>
                    </div>
                  ))}
                  <div className="rounded-lg bg-slate-50 px-1 py-2">
                    <p className="text-lg font-semibold tabular-nums">{knockouts}</p>
                    <p className="text-[11px] leading-tight text-slate-500">Éliminés<br />&nbsp;</p>
                  </div>
                </div>
                <dl className="mt-4 space-y-2 text-sm">
                  {!!o.required_skills.length && <Criteria label="Requises">{o.required_skills.map((x) => <Badge key={x} tone="blue">{x}</Badge>)}</Criteria>}
                  {!!o.preferred_skills.length && <Criteria label="Souhaitées">{o.preferred_skills.map((x) => <Badge key={x}>{x}</Badge>)}</Criteria>}
                  {o.min_experience != null && <Criteria label="Expérience">{o.min_experience} an{o.min_experience > 1 ? 's' : ''} minimum</Criteria>}
                  {!!o.preferred_cities.length && <Criteria label="Villes">{o.preferred_cities.join(', ')}</Criteria>}
                  {questions.some((q) => q.ideal_answer != null) && (
                    <Criteria label="Questions">{questions.filter((q) => q.ideal_answer != null).length} notée(s){questions.some((q) => q.knockout) ? `, ${questions.filter((q) => q.knockout).length} éliminatoire(s)` : ''}</Criteria>
                  )}
                </dl>
              </>
            )}
            <Can edit>
              <Link to="edit" className="mt-4 inline-block text-xs font-medium text-brand-700 hover:underline">{hasCriteria ? 'Modifier les critères' : 'Définir les critères de notation'}</Link>
            </Can>
          </Card>

          <Card className="p-5">
            <div className="flex items-start gap-3">
              <span className="rounded-lg bg-brand-50 p-2 text-brand-700"><FolderOpen className="size-5" /></span>
              <div className="flex-1">
                <h2 className="text-sm font-semibold">Vivier de talents</h2>
                <p className="mt-0.5 text-sm text-slate-600">
                  <span className="text-lg font-semibold tabular-nums text-slate-900">{pool.data ?? '–'}</span> candidat{pool.data === 1 ? '' : 's'} gardé{pool.data === 1 ? '' : 's'} pour de futurs postes
                </p>
              </div>
            </div>
            <div className="mt-4 flex flex-wrap gap-2">
              <Can edit>
                <Button size="sm" onClick={() => setPicking(true)} disabled={!pool.data || archived}><Plus className="size-4" />Ajouter depuis le vivier</Button>
              </Can>
              <Link to="/applications?stage=talentpool"><Button size="sm" variant="ghost">Voir le vivier</Button></Link>
            </div>
          </Card>
        </div>
      </div>
      ) : (
      <div id="panel-offre" role="tabpanel" aria-labelledby="tab-offre" className="grid gap-6 lg:grid-cols-3">
        <div className="min-w-0 space-y-6 lg:col-span-2">
          <Card className="p-5">
            <h2 className="text-sm font-semibold">Description</h2>
            {o.description.trim() ? (
              <JobDescription text={o.description} className="mt-3 text-sm" />
            ) : (
              <p className="mt-3 text-sm text-slate-500">Pas encore de description.</p>
            )}
          </Card>
        </div>

        <div className="space-y-6">
          <Card className="p-5">
            <h2 className="text-sm font-semibold">Statut</h2>
            <div className="mt-3"><Badge tone={st.tone}>{st.label}</Badge></div>
            <p className="mt-2 text-xs text-slate-500">{st.hint}</p>
            {o.status === 'published' && profile?.company && (
              <div className="mt-4">
                <p className="mb-1.5 text-xs font-medium text-slate-600">Lien de candidature</p>
                <CopyField value={jobUrl(profile.company.slug, o.id)} label="Lien de candidature" />
                {shareable && <Can edit><Button size="sm" className="mt-2 w-full" onClick={() => setSharing('manual')}><Share2 className="size-4" />Partager sur les réseaux sociaux</Button></Can>}
              </div>
            )}
            {!archived && (o.closes_at || o.positions > 1 || hiredCount > 0) && (
              <p className="mt-2 text-xs text-slate-600">
                {o.closes_at && <>Candidatures {deadlinePassed ? 'closes depuis' : 'jusqu’au'} {formatDate(o.closes_at)}. </>}
                {hiredCount}/{o.positions} poste(s) pourvu(s).
              </p>
            )}
            {!archived && <Can edit><div className="mt-4 flex flex-wrap gap-2">
              {EDITABLE_OPENING_STATUSES.filter((s) => s !== o.status).map((s) => (
                <Button key={s} size="sm" variant="secondary" loading={setStatus.isPending && setStatus.variables === s} onClick={() => setStatus.mutate(s)}>
                  Passer en « {OPENING_STATUS[s].label.toLowerCase()} »
                </Button>
              ))}
              <Button size="sm" variant="ghost" onClick={() => setClosing(true)}><Archive className="size-4" />Clôturer et archiver</Button>
            </div></Can>}
          </Card>

          <Card className="p-5">
            <h2 className="text-sm font-semibold">Détails</h2>
            <dl className="mt-3 space-y-2.5 text-sm">
              <Row label="Département" icon={Building2}>{o.department?.name ?? '—'}</Row>
              <Row label="Site" icon={MapPin}>{o.location ? `${o.location.name}, ${o.location.city}` : '—'}</Row>
              <Row label="Télétravail" icon={Globe}>{o.remote ? 'Oui' : 'Non'}</Row>
              <Row label="Contrat">{o.type}</Row>
              <Row label="Expérience">{o.experience || '—'}</Row>
              <Row label="Domaine">{o.domain ? domainLabel(o) : '—'}</Row>
              <Row label="Date limite">{o.closes_at ? formatDate(o.closes_at) : 'Aucune'}</Row>
              <Row label="Postes">{o.positions}</Row>
            </dl>
          </Card>

          <Card className="p-5">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-semibold">Questionnaire</h2>
              {o.template && (
                <Link to={`/settings/screening-templates/${o.template.id}`} className="text-xs font-medium text-brand-700 hover:underline">Modifier</Link>
              )}
            </div>
            {!o.template ? (
              <p className="mt-3 text-sm text-slate-500">Formulaire de candidature standard uniquement.</p>
            ) : (
              <>
                <p className="mt-1 flex items-center gap-1.5 text-xs text-slate-500"><ClipboardList className="size-3" />{o.template.name}</p>
                <ol className="mt-3 space-y-2">
                  {questions.map((q, i) => (
                    <li key={q.id} className="text-sm">
                      <span className="text-slate-500">{i + 1}.</span> {q.title}
                      {q.required && <span className="text-red-500"> *</span>}
                      <span className="ml-1 text-xs text-slate-500">({questionTypeLabel(q.type)}{q.ideal_answer != null ? ', notée' : ''}{q.knockout ? ', éliminatoire' : ''})</span>
                    </li>
                  ))}
                  {!questions.length && <li className="text-sm text-slate-500">Ce questionnaire n'a pas encore de question.</li>}
                </ol>
              </>
            )}
          </Card>
        </div>
      </div>
      )}
      {openId && <CandidateDrawer applicationId={openId} onClose={() => setApplication(null)} onOpen={setApplication} />}
      {showClosing && !archived && (
        <CloseOpeningDialog opening={{ id: o.id, title: o.title, positions: o.positions }} candidates={all} onClose={stopClosing} />
      )}
      {showSharing && canEdit && (
        <ShareOpeningDialog open opening={o} company={profile!.company!} onClose={stopSharing}
          justPublished={sharing === 'published' || params.get('partager') === '1'} />
      )}
      {picking && <TalentPoolPicker openingId={o.id} openingTitle={o.title} onClose={() => setPicking(false)} />}
    </>
  )
}

function Row({ label, icon: Icon, children }: { label: string; icon?: typeof MapPin; children: React.ReactNode }) {
  return (
    <div className="flex items-start justify-between gap-4">
      <dt className={cn('flex items-center gap-1.5 text-slate-500')}>{Icon && <Icon className="size-3.5" />}{label}</dt>
      <dd className="text-right font-medium text-slate-800">{children}</dd>
    </div>
  )
}

function Criteria({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex items-start gap-3">
      <dt className="w-24 shrink-0 text-xs text-slate-500">{label}</dt>
      <dd className="flex flex-1 flex-wrap gap-1 text-slate-800">{children}</dd>
    </div>
  )
}
