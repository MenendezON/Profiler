import { useMemo, useState, type ReactNode } from 'react'
import { Link, useParams } from 'react-router'
import { useQuery } from '@tanstack/react-query'
import { Briefcase, Building2, CalendarClock, ChevronRight, Globe, Layers, MapPin, Search, Send } from 'lucide-react'
import { fetchCareersPage, longDate, spontaneousUrl, type PublicOpeningSummary } from '@/lib/careers'
import { formatDate } from '@/lib/utils'
import { Badge, Button, Card, EmptyState, ErrorState, Input, Select, Skeleton, SkeletonRows } from '@/components/ui'
import { PublicFooter } from '@/components/PublicChrome'
import { usePageMeta } from '@/lib/meta'

export function CareersShell({ companyName, slug, website, children }: { companyName?: string; slug?: string; website?: string | null; children: ReactNode }) {
  return (
    <div className="flex min-h-full flex-col bg-slate-50">
      <header className="border-b border-slate-200 bg-white">
        <div className="mx-auto flex h-16 max-w-4xl items-center justify-between px-4 sm:px-6">
          <Link to={slug ? `/careers/${slug}` : '#'} className="flex items-center gap-2 font-semibold text-slate-900">
            <span className="flex size-8 items-center justify-center rounded-lg bg-brand-600 text-sm text-white">{companyName?.[0] ?? '·'}</span>
            {companyName ?? 'Carrières'}
          </Link>
          {website && (
            <a href={website} target="_blank" rel="noopener noreferrer" className="text-sm text-slate-600 hover:text-slate-900">
              Site web <span aria-hidden>↗</span><span className="sr-only">(nouvel onglet)</span>
            </a>
          )}
        </div>
      </header>
      <main id="contenu" className="mx-auto w-full max-w-4xl flex-1 px-4 py-10 sm:px-6">{children}</main>
      <PublicFooter company={companyName} />
    </div>
  )
}

export function OpeningMeta({ o }: { o: PublicOpeningSummary }) {
  return (
    <p className="flex flex-wrap items-center gap-x-4 gap-y-1 text-sm text-slate-500">
      {o.location && <span className="inline-flex items-center gap-1"><MapPin className="size-3.5" />{o.location.city}, {o.location.country}</span>}
      {o.remote && <span className="inline-flex items-center gap-1"><Globe className="size-3.5" />Télétravail possible</span>}
      {o.department && <span className="inline-flex items-center gap-1"><Building2 className="size-3.5" />{o.department}</span>}
      <span className="inline-flex items-center gap-1"><Briefcase className="size-3.5" />{o.type}</span>
      {o.domain && <span className="inline-flex items-center gap-1"><Layers className="size-3.5" />{o.subdomain || o.domain}</span>}
      {o.closes_at && <span className="inline-flex items-center gap-1"><CalendarClock className="size-3.5" />Jusqu’au {longDate(o.closes_at)}</span>}
    </p>
  )
}

export function CareersPage() {
  const { slug = '' } = useParams()
  const [q, setQ] = useState('')
  const [city, setCity] = useState('')

  const { data, isLoading, error, refetch } = useQuery({
    queryKey: ['careers', slug],
    queryFn: () => fetchCareersPage(slug),
  })

  const cities = useMemo(
    () => [...new Set((data?.openings ?? []).map((o) => o.location?.city).filter(Boolean) as string[])].sort(),
    [data],
  )
  const needle = q.trim().toLowerCase()
  const openings = (data?.openings ?? []).filter(
    (o) =>
      (!needle || o.title.toLowerCase().includes(needle) || (o.department ?? '').toLowerCase().includes(needle)) &&
      (!city || o.location?.city === city),
  )

  usePageMeta(data ? {
    title: `Carrières chez ${data.company.name}`,
    description: data.openings.length
      ? `${data.openings.length} poste${data.openings.length > 1 ? 's' : ''} ouvert${data.openings.length > 1 ? 's' : ''} chez ${data.company.name} : ${data.openings.slice(0, 3).map((o) => o.title).join(', ')}. Postulez en ligne en quelques minutes.`
      : `Découvrez les opportunités chez ${data.company.name}.`,
  } : isLoading ? null : { title: 'Page carrières introuvable', noindex: true })

  if (isLoading) {
    return (
      <CareersShell>
        <Skeleton className="h-9 w-72" /><Skeleton className="mt-3 h-4 w-96 max-w-full" />
        <Card className="mt-8"><SkeletonRows rows={4} /></Card>
      </CareersShell>
    )
  }

  if (error) {
    return <CareersShell><Card><ErrorState message={error.message} onRetry={() => refetch()} /></Card></CareersShell>
  }

  if (!data) {
    return (
      <CareersShell>
        <Card>
          <EmptyState icon={<Briefcase className="size-5" />} title="Page carrières introuvable" description="Vérifiez le lien reçu ou contactez directement l'entreprise." />
        </Card>
      </CareersShell>
    )
  }

  return (
    <CareersShell companyName={data.company.name} slug={slug} website={data.company.website}>
      <div className="mb-8">
        <h1 className="text-3xl font-semibold tracking-tight text-slate-900">Rejoignez {data.company.name}</h1>
        <p className="mt-2 text-slate-600">
          {data.openings.length
            ? `${data.openings.length} poste${data.openings.length > 1 ? 's' : ''} ouvert${data.openings.length > 1 ? 's' : ''}. Trouvez celui qui vous correspond et postulez en quelques minutes.`
            : "Aucun poste n'est ouvert pour le moment. Vous pouvez tout de même nous envoyer votre candidature : nous vous contacterons dès qu'un poste correspondra à votre profil."}
        </p>
        {!data.openings.length && (
          <Link to={spontaneousUrl(slug)} className="mt-6 inline-block"><Button><Send className="size-4" />Envoyer une candidature spontanée</Button></Link>
        )}
      </div>

      {data.openings.length > 3 && (
        <div className="mb-4 grid gap-2 sm:grid-cols-[1fr_12rem]">
          <div className="relative">
            <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-slate-500" />
            <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Rechercher un poste" className="pl-9" aria-label="Rechercher un poste" />
          </div>
          {cities.length > 1 && (
            <Select value={city} onChange={(e) => setCity(e.target.value)} aria-label="Ville">
              <option value="">Toutes les villes</option>
              {cities.map((c) => <option key={c}>{c}</option>)}
            </Select>
          )}
        </div>
      )}

      {!!data.openings.length && (
        <Card>
          {openings.length ? (
            <ul className="divide-y divide-slate-100">
              {openings.map((o) => (
                <li key={o.id}>
                  <Link to={`jobs/${o.id}`} className="group flex items-center gap-4 px-5 py-5 hover:bg-slate-50">
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <h2 className="font-semibold text-slate-900 group-hover:text-brand-700">{o.title}</h2>
                        {o.experience && <Badge>{o.experience}</Badge>}
                      </div>
                      <div className="mt-1.5"><OpeningMeta o={o} /></div>
                    </div>
                    <span className="hidden text-xs text-slate-500 sm:block">Publiée le {formatDate(o.created_at)}</span>
                    <ChevronRight className="size-5 text-slate-300 group-hover:text-brand-700" />
                  </Link>
                </li>
              ))}
            </ul>
          ) : (
            <EmptyState
              icon={<Search className="size-5" />}
              title={`Aucun poste ne correspond${needle ? ` à « ${q.trim()} »` : ''}${city ? ` à ${city}` : ''}`}
              description={`Essayez un mot plus court ou un autre intitulé${city ? ', ou élargissez à toutes les villes' : ''}. ${data.openings.length} poste${data.openings.length > 1 ? 's sont' : ' est'} ouvert${data.openings.length > 1 ? 's' : ''} en ce moment.`}
              action={<Button variant="secondary" size="sm" onClick={() => { setQ(''); setCity('') }}>Voir tous les postes</Button>}
            />
          )}
        </Card>
      )}

      {!!data.openings.length && (
        <div className="mt-8 flex flex-wrap items-center justify-between gap-3 rounded-lg border border-dashed border-slate-300 px-5 py-4">
          <p className="text-sm text-slate-700"><strong>Aucun poste ne vous correspond ?</strong> Laissez-nous votre CV, nous penserons à vous pour les prochaines offres.</p>
          <Link to={spontaneousUrl(slug)} className="text-sm font-medium text-brand-700 hover:underline">Candidature spontanée →</Link>
        </div>
      )}
    </CareersShell>
  )
}
