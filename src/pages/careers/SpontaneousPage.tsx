import { useRef, useState, type FormEvent } from 'react'
import { Link, useParams } from 'react-router'
import { useMutation, useQuery } from '@tanstack/react-query'
import { ArrowLeft, Briefcase, FolderOpen, Mail, PartyPopper } from 'lucide-react'
import { fetchCareersPage, submitSpontaneous } from '@/lib/careers'
import { validateResume } from '@/lib/applications'
import { usePageMeta } from '@/lib/meta'
import { useFormDraft } from '@/lib/drafts'
import { Alert, Button, Card, Checkbox, EmptyState, ErrorState, Field, FieldError, Input, Skeleton, SkeletonRows, Textarea } from '@/components/ui'
import { DraftNotice } from '@/components/DraftNotice'
import { TagInput } from '@/components/TagInput'
import { DomainPicker } from '@/components/DomainPicker'
import type { DomainValue } from '@/lib/domains'
import { CareersShell } from './CareersPage'
import { FilePick } from './JobPage'

/** Candidature spontanée : le candidat est rangé automatiquement dans le vivier de l'entreprise. */
export function SpontaneousPage() {
  const { slug = '' } = useParams()
  const [resume, setResume] = useState<File | null>(null)
  const [coverLetter, setCoverLetter] = useState<File | null>(null)
  const [skills, setSkills] = useState<string[]>([])
  const [domain, setDomain] = useState<DomainValue>({ domain: '', subdomain: '' })
  const [formError, setFormError] = useState<string | null>(null)
  const openedAt = useRef(Date.now())
  const draft = useFormDraft(`spontaneous:${slug}`)

  const { data, isLoading, error, refetch } = useQuery({ queryKey: ['careers', slug], queryFn: () => fetchCareersPage(slug) })

  usePageMeta(data ? {
    title: `Candidature spontanée — ${data.company.name}`,
    description: `Envoyez votre CV à ${data.company.name} : votre profil sera étudié pour les prochains postes.`,
  } : isLoading ? null : { title: 'Page carrières introuvable', noindex: true })

  const send = useMutation({
    mutationFn: async (f: FormData) => {
      if (!data) throw new Error('Page indisponible.')
      if (!resume) throw new Error('Veuillez joindre votre CV.')
      const s = (k: string) => String(f.get(k) ?? '').trim()
      await submitSpontaneous({
        slug, companyId: data.company.id,
        firstName: s('first_name'), lastName: s('last_name'), email: s('email'), phone: s('phone'), city: s('city'),
        experience: Number(s('experience') || 0), skills, domain: domain.domain, subdomain: domain.subdomain,
        message: s('message'), resume, coverLetter, website: s('website'), elapsedMs: Date.now() - openedAt.current,
      })
    },
    onSuccess: () => { draft.clear(); window.scrollTo({ top: 0, behavior: 'smooth' }) },
  })

  function pick(set: (f: File | null) => void) {
    return (e: React.ChangeEvent<HTMLInputElement>) => {
      const f = e.target.files?.[0] ?? null
      const invalid = f ? validateResume(f) : null
      setFormError(invalid)
      set(invalid ? null : f)
      e.target.value = ''
    }
  }

  function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    setFormError(null)
    send.mutate(new FormData(e.currentTarget))
  }

  if (isLoading) {
    return <CareersShell slug={slug}><Skeleton className="h-9 w-72" /><Card className="mt-8"><SkeletonRows rows={5} /></Card></CareersShell>
  }
  if (error) return <CareersShell slug={slug}><Card><ErrorState message={error.message} onRetry={() => refetch()} /></Card></CareersShell>
  if (!data) {
    return (
      <CareersShell>
        <Card><EmptyState icon={<Briefcase className="size-5" />} title="Page carrières introuvable" description="Vérifiez le lien reçu ou contactez directement l'entreprise." /></Card>
      </CareersShell>
    )
  }

  if (send.isSuccess) {
    return (
      <CareersShell companyName={data.company.name} slug={slug} website={data.company.website}>
        <Card className="p-8 text-center sm:p-10">
          <div className="pop-in mx-auto flex size-16 items-center justify-center rounded-full bg-emerald-50 text-emerald-700"><PartyPopper className="size-8" aria-hidden /></div>
          <h1 className="mt-4 text-2xl font-semibold" tabIndex={-1} ref={(el) => el?.focus()}>Candidature envoyée, merci !</h1>
          <p className="mx-auto mt-2 max-w-md text-slate-600">Votre profil rejoint le vivier de {data.company.name}.</p>
          <ol className="mx-auto mt-8 max-w-sm space-y-4 text-left text-sm">
            <li className="flex gap-3"><FolderOpen className="mt-0.5 size-4 shrink-0 text-slate-600" /><span><strong className="text-slate-900">Votre CV est conservé</strong> et consulté à chaque nouveau recrutement.</span></li>
            <li className="flex gap-3"><Mail className="mt-0.5 size-4 shrink-0 text-slate-600" /><span><strong className="text-slate-900">Nous vous contactons</strong> si un poste correspond à votre profil.</span></li>
          </ol>
          <Link to={`/careers/${slug}`} className="mt-8 inline-block"><Button variant="secondary">Voir les postes ouverts</Button></Link>
        </Card>
      </CareersShell>
    )
  }

  return (
    <CareersShell companyName={data.company.name} slug={slug} website={data.company.website}>
      <Link to={`/careers/${slug}`} className="mb-6 inline-flex items-center gap-1 text-sm text-slate-500 hover:text-slate-900">
        <ArrowLeft className="size-4" />Tous les postes
      </Link>
      <h1 className="text-3xl font-semibold tracking-tight text-slate-900">Candidature spontanée</h1>
      <p className="mt-2 max-w-2xl text-slate-600">
        Aucun poste ne correspond à votre profil pour l'instant ? Envoyez votre CV à {data.company.name} : il sera étudié pour les prochains recrutements.
      </p>

      <Card className="mt-8 max-w-2xl p-6">
        <form ref={draft.ref} onSubmit={onSubmit} className="space-y-4">
          <DraftNotice restoredAt={draft.restoredAt} onDiscard={draft.clear} />
          {(formError || send.error) && <Alert>{formError ?? send.error!.message}</Alert>}
          <div aria-hidden="true" className="absolute -left-[10000px] h-px w-px overflow-hidden">
            <label htmlFor="website">Site web</label>
            <input id="website" name="website" type="text" tabIndex={-1} autoComplete="off" data-no-draft />
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Prénom *" htmlFor="first_name"><Input id="first_name" name="first_name" autoComplete="given-name" required maxLength={100} /></Field>
            <Field label="Nom *" htmlFor="last_name"><Input id="last_name" name="last_name" autoComplete="family-name" required maxLength={100} /></Field>
            <Field label="E-mail *" htmlFor="email"><Input id="email" name="email" type="email" autoComplete="email" required /></Field>
            <Field label="Téléphone *" htmlFor="phone"><Input id="phone" name="phone" type="tel" autoComplete="tel" placeholder="+221 77 000 00 00" required minLength={6} maxLength={30} /></Field>
            <Field label="Ville *" htmlFor="city"><Input id="city" name="city" autoComplete="address-level2" required maxLength={100} /></Field>
            <Field label="Expérience (années) *" htmlFor="experience"><Input id="experience" name="experience" type="number" min={0} max={60} required /></Field>
          </div>
          <Field label="Domaine souhaité" htmlFor="domain" hint="Tapez pour chercher, ex. Finance, Informatique, Production.">
            <DomainPicker id="domain" value={domain} onChange={setDomain} placeholder="Choisir un domaine" />
          </Field>
          <Field label="Vos principales compétences" htmlFor="skills" hint="Tapez une compétence puis appuyez sur Entrée.">
            <TagInput id="skills" value={skills} onChange={setSkills} placeholder="ex. Excel, Soudure TIG" />
          </Field>
          <FilePick label="CV *" file={resume} onPick={pick(setResume)} onClear={() => setResume(null)} />
          <FilePick label="Lettre de motivation" file={coverLetter} onPick={pick(setCoverLetter)} onClear={() => setCoverLetter(null)} />
          <p className="-mt-2 text-xs text-slate-500">PDF, Word ou image, 10 Mo maximum.</p>
          <Field label="Message" htmlFor="message" hint="Facultatif : le type de poste recherché, vos disponibilités…">
            <Textarea id="message" name="message" rows={4} maxLength={3000} />
          </Field>
          <div className="rounded-lg bg-slate-50 p-3">
            <Checkbox
              id="consent" name="consent" required
              label={<span className="text-xs text-slate-600">J'accepte que {data.company.name} conserve mes données dans son vivier de candidats pour me proposer des postes (<Link to="/privacy" className="underline">politique de confidentialité</Link>).</span>}
            />
            <FieldError id="consent" />
          </div>
          <Button type="submit" className="w-full sm:w-auto" loading={send.isPending}>Envoyer ma candidature</Button>
        </form>
      </Card>
    </CareersShell>
  )
}
