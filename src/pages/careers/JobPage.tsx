import { useEffect, useRef, useState, type FormEvent } from 'react'
import { Link, useParams, useSearchParams } from 'react-router'
import { useMutation, useQuery } from '@tanstack/react-query'
import { ArrowLeft, Briefcase, CalendarCheck, FileText, Mail, PartyPopper, Search, Upload, X } from 'lucide-react'
import { supabase } from '@/lib/supabase'
import type { Json } from '@/lib/database.types'
import { RESUME_ACCEPT, validateResume } from '@/lib/applications'
import { fetchPublicOpening, longDate, spontaneousUrl, uploadApplicationFile, type PublicQuestion } from '@/lib/careers'
import { formatDate } from '@/lib/utils'
import { Alert, Badge, Button, Card, Checkbox, EmptyState, ErrorState, Field, FieldError, Input, Select, Skeleton, SkeletonRows, Textarea } from '@/components/ui'
import { usePageMeta } from '@/lib/meta'
import { useFormDraft } from '@/lib/drafts'
import { DraftNotice } from '@/components/DraftNotice'
import { CareersShell, OpeningMeta } from './CareersPage'
import { TagInput } from '@/components/TagInput'
import { JobDescription } from '@/components/JobDescription'

export function JobPage() {
  const { slug = '', openingId = '' } = useParams()
  const [resume, setResume] = useState<File | null>(null)
  const [coverLetter, setCoverLetter] = useState<File | null>(null)
  const [formError, setFormError] = useState<string | null>(null)
  const [skills, setSkills] = useState<string[]>([])
  const openedAt = useRef(Date.now())
  // Canal d'origine quand le lien a été partagé sur un réseau (?utm_source=linkedin…)
  const [search] = useSearchParams()
  const utmSource = search.get('utm_source') ?? undefined
  const draft = useFormDraft(`apply:${openingId}`)
  const [formInView, setFormInView] = useState(false)

  const { data, isLoading, error, refetch } = useQuery({
    queryKey: ['public-opening', slug, openingId],
    queryFn: () => fetchPublicOpening(slug, openingId),
  })

  usePageMeta(data ? {
    title: `${data.opening.title} — ${data.company.name}`,
    description: summarize(data.opening.description) ||
      `${data.company.name} recrute : ${data.opening.title} (${data.opening.type}${data.opening.location ? `, ${data.opening.location.city}` : ''}). Postulez en ligne.`,
    image: `${window.location.origin}/api/og?slug=${encodeURIComponent(slug)}&id=${encodeURIComponent(openingId)}`,
    noindex: !data.opening.is_open,
  } : isLoading ? null : { title: 'Offre indisponible', noindex: true })

  const apply = useMutation({
    mutationFn: async (form: FormData) => {
      if (!data) throw new Error("Ce poste n'est plus disponible.")
      const s = (k: string) => String(form.get(k) ?? '').trim()
      const answers = collectAnswers(data.questions, form)
      const missing = data.questions.find((q) => q.required && isEmpty(answers[q.id]))
      if (missing) throw new Error(`Veuillez répondre à : ${missing.title}`)
      if (!resume) throw new Error('Veuillez joindre votre CV.')

      const folder = crypto.randomUUID()
      const resumePath = await uploadApplicationFile(data.company.id, folder, resume, 'resume')
      const coverPath = coverLetter ? await uploadApplicationFile(data.company.id, folder, coverLetter, 'cover-letter') : undefined

      const { error } = await supabase.rpc('submit_application', {
        p_opening_id: data.opening.id,
        p_first_name: s('first_name'),
        p_last_name: s('last_name'),
        p_email: s('email'),
        p_phone: s('phone'),
        p_city: s('city'),
        p_experience: Number(s('experience') || 0),
        p_resume_path: resumePath,
        p_cover_letter_path: coverPath,
        p_answers: answers,
        p_skills: skills,
        // Anti-spam : champ piège (vide pour un humain) et temps passé sur le formulaire.
        p_website: s('website') || undefined,
        p_elapsed_ms: Date.now() - openedAt.current,
        p_source: utmSource,
      })
      if (error) throw new Error(error.message)
    },
    onSuccess: () => { draft.clear(); window.scrollTo({ top: 0, behavior: 'smooth' }) },
  })

  // Le bouton « Postuler » fixe (mobile) disparaît quand le formulaire est à l'écran : une seule action visible.
  useEffect(() => {
    const form = document.getElementById('postuler')
    if (!form) return
    const io = new IntersectionObserver(([e]) => setFormInView(e.isIntersecting), { threshold: 0.05 })
    io.observe(form)
    return () => io.disconnect()
  }, [data, apply.isSuccess])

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
    apply.mutate(new FormData(e.currentTarget))
  }

  if (isLoading) {
    return (
      <CareersShell slug={slug}>
        <Skeleton className="h-9 w-80 max-w-full" /><Skeleton className="mt-3 h-4 w-64" />
        <div className="mt-8 grid gap-8 lg:grid-cols-5">
          <Card className="lg:col-span-3"><SkeletonRows rows={5} /></Card>
          <Card className="lg:col-span-2"><SkeletonRows rows={4} /></Card>
        </div>
      </CareersShell>
    )
  }

  if (error) {
    return <CareersShell slug={slug}><Card><ErrorState message={error.message} onRetry={() => refetch()} /></Card></CareersShell>
  }

  if (!data) {
    return (
      <CareersShell slug={slug}>
        <Card>
          <EmptyState
            icon={<Briefcase className="size-5" />}
            title="Ce poste n'est plus disponible"
            description="Il a peut-être été pourvu ou fermé."
            action={<Link to={`/careers/${slug}`}><Button variant="secondary" size="sm">Voir les postes ouverts</Button></Link>}
          />
        </Card>
      </CareersShell>
    )
  }

  const { company, opening, questions } = data

  if (!opening.is_open && !apply.isSuccess) {
    return (
      <CareersShell companyName={company.name} slug={slug} website={company.website}>
        <Card>
          <EmptyState
            icon={<Briefcase className="size-5" />}
            title={`Les candidatures sont closes pour « ${opening.title} »`}
            description={opening.closes_at ? `La date limite était le ${longDate(opening.closes_at)}. Découvrez nos autres postes, ou laissez-nous votre CV pour les prochaines offres.` : 'Découvrez nos autres postes.'}
            action={
              <div className="flex flex-wrap justify-center gap-2">
                <Link to={`/careers/${slug}`}><Button>Voir les postes ouverts</Button></Link>
                <Link to={spontaneousUrl(slug)}><Button variant="secondary">Candidature spontanée</Button></Link>
              </div>
            }
          />
        </Card>
      </CareersShell>
    )
  }

  if (apply.isSuccess) {
    return (
      <CareersShell companyName={company.name} slug={slug} website={company.website}>
        <Card className="p-8 text-center sm:p-10">
          <div className="pop-in mx-auto flex size-16 items-center justify-center rounded-full bg-emerald-50 text-emerald-700">
            <PartyPopper className="size-8" aria-hidden />
          </div>
          <h1 className="mt-4 text-2xl font-semibold" tabIndex={-1} ref={(el) => el?.focus()}>Candidature envoyée, bravo !</h1>
          <p className="mx-auto mt-2 max-w-md text-slate-600">
            Merci d'avoir postulé au poste de <strong>{opening.title}</strong> chez {company.name}. Votre dossier est bien arrivé.
          </p>
          <ol className="mx-auto mt-8 max-w-sm space-y-4 text-left text-sm">
            <li className="flex gap-3"><Search className="mt-0.5 size-4 shrink-0 text-slate-600" /><span><strong className="text-slate-900">Étude du dossier.</strong> L'équipe de recrutement examine chaque candidature.</span></li>
            <li className="flex gap-3"><Mail className="mt-0.5 size-4 shrink-0 text-slate-600" /><span><strong className="text-slate-900">Réponse par e-mail ou téléphone</strong> si votre profil correspond — pensez à vérifier vos courriers indésirables.</span></li>
            <li className="flex gap-3"><CalendarCheck className="mt-0.5 size-4 shrink-0 text-slate-600" /><span><strong className="text-slate-900">Entretien</strong> avec l'équipe pour faire connaissance.</span></li>
          </ol>
          <Link to={`/careers/${slug}`} className="mt-8 inline-block"><Button variant="secondary">Voir les autres postes</Button></Link>
        </Card>
      </CareersShell>
    )
  }

  return (
    <CareersShell companyName={company.name} slug={slug} website={company.website}>
      <Link to={`/careers/${slug}`} className="mb-6 inline-flex items-center gap-1 text-sm text-slate-500 hover:text-slate-900">
        <ArrowLeft className="size-4" />Tous les postes
      </Link>

      <div className="mb-8">
        <div className="flex flex-wrap items-center gap-2">
          <h1 className="text-3xl font-semibold tracking-tight text-slate-900">{opening.title}</h1>
          {opening.experience && <Badge>{opening.experience}</Badge>}
        </div>
        <div className="mt-3"><OpeningMeta o={opening} /></div>
        <p className="mt-2 text-xs text-slate-500">
          Réf. {opening.code} · publiée le {formatDate(opening.created_at)}
          {opening.closes_at && <> · <strong className="font-semibold text-slate-700">candidatures jusqu’au {longDate(opening.closes_at)}</strong></>}
        </p>
      </div>

      <div className="grid gap-8 lg:grid-cols-5">
        <section className="lg:col-span-3">
          <Card className="p-6">
            <h2 className="mb-3 text-sm font-semibold uppercase tracking-wide text-slate-500">Le poste</h2>
            {opening.description.trim() ? (
              <JobDescription text={opening.description} />
            ) : (
              <p className="text-slate-500">Postulez pour en savoir plus sur ce poste.</p>
            )}
          </Card>
        </section>

        <section className="lg:col-span-2" aria-labelledby="apply-heading">
          <Card className="p-6 lg:sticky lg:top-6">
            <h2 id="apply-heading" className="text-lg font-semibold">Postuler à ce poste</h2>
            <form ref={draft.ref} onSubmit={onSubmit} className="mt-4 space-y-4" id="postuler">
              <DraftNotice restoredAt={draft.restoredAt} onDiscard={draft.clear} />
              {(formError || apply.error) && <Alert>{formError ?? apply.error!.message}</Alert>}
              {/* Pot de miel anti-robot : invisible et ignoré par les lecteurs d'écran. */}
              <div aria-hidden="true" className="absolute -left-[10000px] h-px w-px overflow-hidden">
                <label htmlFor="website">Site web</label>
                <input id="website" name="website" type="text" tabIndex={-1} autoComplete="off" data-no-draft />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <Field label="Prénom *" htmlFor="first_name"><Input id="first_name" name="first_name" autoComplete="given-name" required maxLength={100} /></Field>
                <Field label="Nom *" htmlFor="last_name"><Input id="last_name" name="last_name" autoComplete="family-name" required maxLength={100} /></Field>
              </div>
              <Field label="E-mail *" htmlFor="email"><Input id="email" name="email" type="email" autoComplete="email" required /></Field>
              <Field label="Téléphone *" htmlFor="phone"><Input id="phone" name="phone" type="tel" autoComplete="tel" placeholder="+221 77 000 00 00" required minLength={6} maxLength={30} /></Field>
              <div className="grid grid-cols-2 gap-3">
                <Field label="Ville *" htmlFor="city"><Input id="city" name="city" autoComplete="address-level2" required maxLength={100} /></Field>
                <Field label="Expérience (années) *" htmlFor="experience"><Input id="experience" name="experience" type="number" min={0} max={60} required /></Field>
              </div>

              <Field label="Vos principales compétences" htmlFor="skills" hint={opening.skills?.length ? 'Tapez puis appuyez sur Entrée, ou choisissez parmi les compétences du poste.' : 'Tapez une compétence puis appuyez sur Entrée.'}>
                <TagInput id="skills" value={skills} onChange={setSkills} placeholder="ex. Excel, Soudure TIG" suggestions={opening.skills ?? []} />
              </Field>

              <FilePick label="CV *" file={resume} onPick={pick(setResume)} onClear={() => setResume(null)} />
              <FilePick label="Lettre de motivation" file={coverLetter} onPick={pick(setCoverLetter)} onClear={() => setCoverLetter(null)} />
              <p className="-mt-2 text-xs text-slate-500">PDF, Word ou image, 10 Mo maximum.</p>

              {questions.map((q) => <PublicQuestionInput key={q.id} q={q} />)}

              <div className="rounded-lg bg-slate-50 p-3">
                <Checkbox
                  id="consent"
                  name="consent"
                  required
                  label={<span className="text-xs text-slate-600">J'accepte que {company.name} conserve et traite mes données personnelles pour étudier ma candidature (<Link to="/privacy" className="underline">politique de confidentialité</Link>).</span>}
                />
                <FieldError id="consent" />
              </div>

              <Button type="submit" className="w-full" loading={apply.isPending}>Envoyer ma candidature</Button>
            </form>
          </Card>
        </section>
      </div>

      {/* Mobile : un seul appel à l'action, toujours visible, qui mène au formulaire. */}
      <div className={`fixed inset-x-0 bottom-0 z-40 border-t border-slate-200 bg-white p-3 transition-transform lg:hidden ${formInView ? 'translate-y-full' : ''}`} inert={formInView}>
        <a href="#postuler" className="flex h-11 w-full items-center justify-center rounded-lg bg-brand-600 text-sm font-semibold text-white hover:bg-brand-700">
          Postuler à ce poste
        </a>
      </div>
      <div className="h-16 lg:hidden" aria-hidden />
    </CareersShell>
  )
}

/** Première phrase utile de la description, pour les aperçus et moteurs de recherche. */
function summarize(text: string) {
  const t = text.replace(/\*\*/g, '').replace(/^#{1,3}\s+/gm, '').replace(/\s+/g, ' ').trim()
  return t.length > 160 ? `${t.slice(0, 157).replace(/\s+\S*$/, '')}…` : t
}

export function FilePick({ label, file, onPick, onClear }: { label: string; file: File | null; onPick: (e: React.ChangeEvent<HTMLInputElement>) => void; onClear: () => void }) {
  return (
    <div>
      <p className="mb-1.5 text-sm font-medium text-slate-700">{label}</p>
      {file ? (
        <div className="flex items-center gap-2 rounded-lg border border-slate-200 px-3 py-2">
          <FileText className="size-5 text-brand-700" />
          <span className="min-w-0 flex-1 truncate text-sm">{file.name}</span>
          <button type="button" onClick={onClear} className="rounded p-1 text-slate-500 hover:bg-slate-100" aria-label={`Retirer : ${label}`}><X className="size-4" /></button>
        </div>
      ) : (
        <label className="flex cursor-pointer items-center justify-center gap-2 rounded-lg border-2 border-dashed border-slate-300 px-3 py-4 text-sm text-slate-500 hover:border-brand-400 hover:text-brand-700">
          <Upload className="size-4" />Choisir un fichier
          <input type="file" accept={RESUME_ACCEPT} className="sr-only" onChange={onPick} />
        </label>
      )}
    </div>
  )
}

function PublicQuestionInput({ q }: { q: PublicQuestion }) {
  const id = `q_${q.id}`
  const label = `${q.title}${q.required ? ' *' : ''}`
  switch (q.type) {
    case 'long_text':
      return <Field label={label} htmlFor={id}><Textarea id={id} name={id} rows={3} required={q.required} maxLength={5000} /></Field>
    case 'number':
      return <Field label={label} htmlFor={id}><Input id={id} name={id} type="number" required={q.required} /></Field>
    case 'date':
      return <Field label={label} htmlFor={id}><Input id={id} name={id} type="date" required={q.required} /></Field>
    case 'yes_no':
      return (
        <fieldset>
          <legend className="mb-1.5 text-sm font-medium text-slate-700">{label}</legend>
          <div className="flex gap-5 text-sm">
            <label className="flex items-center gap-2"><input type="radio" name={id} value="yes" required={q.required} className="accent-brand-600" />Oui</label>
            <label className="flex items-center gap-2"><input type="radio" name={id} value="no" className="accent-brand-600" />Non</label>
          </div>
        </fieldset>
      )
    case 'dropdown':
      return (
        <Field label={label} htmlFor={id}>
          <Select id={id} name={id} defaultValue="" required={q.required}>
            <option value="">— Choisir —</option>
            {q.options.map((o) => <option key={o}>{o}</option>)}
          </Select>
        </Field>
      )
    case 'multiple_choice':
      return (
        <fieldset>
          <legend className="mb-1.5 text-sm font-medium text-slate-700">{label}</legend>
          <div className="flex flex-wrap gap-x-5 gap-y-2">{q.options.map((o) => <Checkbox key={o} name={id} value={o} label={o} />)}</div>
        </fieldset>
      )
    default:
      return <Field label={label} htmlFor={id}><Input id={id} name={id} required={q.required} maxLength={5000} /></Field>
  }
}

function collectAnswers(questions: PublicQuestion[], form: FormData): Record<string, Json> {
  const out: Record<string, Json> = {}
  for (const q of questions) {
    const key = `q_${q.id}`
    if (q.type === 'multiple_choice') {
      const v = form.getAll(key).map(String)
      if (v.length) out[q.id] = v
    } else if (q.type === 'yes_no') {
      const v = form.get(key)
      if (v) out[q.id] = v === 'yes'
    } else if (q.type === 'number') {
      const v = String(form.get(key) ?? '').trim()
      if (v) out[q.id] = Number(v)
    } else {
      const v = String(form.get(key) ?? '').trim()
      if (v) out[q.id] = v
    }
  }
  return out
}

const isEmpty = (v: Json | undefined) => v === undefined || v === null || v === '' || (Array.isArray(v) && !v.length)
