import { useState, type FormEvent } from 'react'
import { Link, useNavigate, useParams } from 'react-router'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { ArrowDown, ArrowUp, ClipboardList, Pencil, Plus, Trash2 } from 'lucide-react'
import { supabase } from '@/lib/supabase'
import { formatDate, unwrap } from '@/lib/utils'
import type { Json, Tables } from '@/lib/database.types'
import { QUESTION_TYPES, questionHasOptions, questionTypeLabel, type QuestionType } from '@/lib/constants'
import { Alert, Badge, Button, Card, Checkbox, Dialog, EmptyState, Field, Input, PageHeader, PageSkeleton, Select, SkeletonRows, Textarea } from '@/components/ui'
import { BackTo } from './LocationsPages'
import { Can, useRole } from '@/lib/auth'

type Question = Tables<'questions'>
const KEY = ['screening-templates']

// ============================================================ list

export function ScreeningTemplatesListPage() {
  const navigate = useNavigate()
  const qc = useQueryClient()
  const [creating, setCreating] = useState(false)

  const { data, isLoading, error, refetch } = useQuery({
    queryKey: KEY,
    queryFn: async () =>
      unwrap(await supabase.from('screening_templates').select('*, questions(count), openings(count)').order('name')),
  })

  const create = useMutation({
    mutationFn: async (name: string) =>
      unwrap(await supabase.from('screening_templates').insert({ name }).select('id').single()),
    onSuccess: (row) => {
      qc.invalidateQueries({ queryKey: KEY })
      navigate(row.id)
    },
  })

  const remove = useMutation({
    mutationFn: async (id: string) => unwrap(await supabase.from('screening_templates').delete().eq('id', id)),
    onSuccess: () => qc.invalidateQueries({ queryKey: KEY }),
  })

  function onCreate(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    create.mutate(String(new FormData(e.currentTarget).get('name') ?? '').trim())
  }

  const addButton = (
    <Button onClick={() => setCreating(true)}><Plus className="size-4" />Nouveau questionnaire</Button>
  )

  return (
    <>
      <BackTo to="/settings" label="Paramètres" />
      <PageHeader
        title="Questionnaires"
        description="Modèles de questions pour vos candidatures. Associez-en un à une offre pour poser des questions supplémentaires aux candidats."
        actions={<Can edit>{addButton}</Can>}
      />
      {(error || remove.error) && <Alert onRetry={error ? () => refetch() : undefined}>{(error ?? remove.error)!.message}</Alert>}
      <Card>
        {isLoading ? (
          <SkeletonRows />
        ) : !data?.length ? (
          <EmptyState
            icon={<ClipboardList className="size-5" />}
            title="Aucun questionnaire pour le moment"
            description="Créez un questionnaire comme « Postes informatiques » ou « Personnel d'atelier » et ajoutez les questions à poser aux candidats."
            action={<Can edit><Button size="sm" onClick={() => setCreating(true)}><Plus className="size-4" />Nouveau questionnaire</Button></Can>}
          />
        ) : (
          <ul className="divide-y divide-slate-100">
            {data.map((t) => {
              const used = t.openings[0]?.count ?? 0
              return (
                <li key={t.id} className="flex items-center gap-4 px-5 py-3 hover:bg-slate-50">
                  <Link to={t.id} className="min-w-0 flex-1">
                    <p className="font-medium text-slate-900">{t.name}</p>
                    <p className="text-xs text-slate-500">
                      {t.questions[0]?.count ?? 0} question(s) · utilisé par {used} offre(s) · modifié le {formatDate(t.updated_at)}
                    </p>
                  </Link>
                  <Link to={t.id} className="rounded-md p-1.5 text-slate-500 hover:bg-slate-100 hover:text-slate-900" title="Modifier">
                    <Pencil className="size-4" />
                  </Link>
                  <button
                    title="Supprimer"
                    className="rounded-md p-1.5 text-slate-500 hover:bg-red-50 hover:text-red-600"
                    onClick={() =>
                      confirm(
                        used
                          ? `« ${t.name} » est utilisé par ${used} offre(s). Le supprimer quand même ? Ces offres n'auront plus de questionnaire.`
                          : `Supprimer « ${t.name} » et ses questions ?`,
                      ) && remove.mutate(t.id)
                    }
                  >
                    <Trash2 className="size-4" />
                  </button>
                </li>
              )
            })}
          </ul>
        )}
      </Card>

      <Dialog
        open={creating}
        onClose={() => setCreating(false)}
        title="Nouveau questionnaire"
        footer={
          <>
            <Button variant="secondary" onClick={() => setCreating(false)}>Annuler</Button>
            <Button type="submit" form="new-template" loading={create.isPending}>Créer</Button>
          </>
        }
      >
        <form id="new-template" onSubmit={onCreate} className="space-y-3">
          {create.error && <Alert>{create.error.message}</Alert>}
          <Field label="Nom du questionnaire" htmlFor="tpl-name">
            <Input id="tpl-name" name="name" placeholder="ex. Postes informatiques" autoFocus required />
          </Field>
        </form>
      </Dialog>
    </>
  )
}

// ============================================================ detail / editor

export function ScreeningTemplateDetailPage() {
  const { id } = useParams()
  const navigate = useNavigate()
  const qc = useQueryClient()
  const key = [...KEY, id]
  const [editing, setEditing] = useState<Question | 'new' | null>(null)
  const [renaming, setRenaming] = useState(false)
  const { canEdit } = useRole()

  const { data, isLoading, error } = useQuery({
    queryKey: key,
    queryFn: async () =>
      unwrap(
        await supabase
          .from('screening_templates')
          .select('*, questions(*)')
          .eq('id', id!)
          .order('position', { referencedTable: 'questions' })
          .single(),
      ),
  })
  const questions = data?.questions ?? []
  const refresh = () => {
    qc.invalidateQueries({ queryKey: key })
    qc.invalidateQueries({ queryKey: KEY, exact: true })
  }

  const rename = useMutation({
    mutationFn: async (name: string) => unwrap(await supabase.from('screening_templates').update({ name }).eq('id', id!)),
    onSuccess: () => { refresh(); setRenaming(false) },
  })

  const removeTemplate = useMutation({
    mutationFn: async () => unwrap(await supabase.from('screening_templates').delete().eq('id', id!)),
    onSuccess: () => { qc.invalidateQueries({ queryKey: KEY }); navigate('/settings/screening-templates') },
  })

  const removeQuestion = useMutation({
    mutationFn: async (qid: string) => unwrap(await supabase.from('questions').delete().eq('id', qid)),
    onSuccess: refresh,
  })

  // Swap with neighbour, then renumber 0..n so positions stay dense.
  const move = useMutation({
    mutationFn: async ({ index, dir }: { index: number; dir: -1 | 1 }) => {
      const order = [...questions]
      const j = index + dir
      ;[order[index], order[j]] = [order[j], order[index]]
      const changed = order.map((q, pos) => ({ q, pos })).filter(({ q, pos }) => q.position !== pos)
      for (const { q, pos } of changed) unwrap(await supabase.from('questions').update({ position: pos }).eq('id', q.id))
    },
    onSuccess: refresh,
  })

  if (isLoading) return <PageSkeleton />
  if (error || !data) return <Alert>{error?.message ?? 'Questionnaire introuvable'}</Alert>

  const mutationError = rename.error ?? removeTemplate.error ?? removeQuestion.error ?? move.error

  return (
    <>
      <BackTo to="/settings/screening-templates" label="Questionnaires" />
      <PageHeader
        title={data.name}
        description={`${questions.length} question(s) ajoutée(s) au formulaire de candidature standard.`}
        actions={
          <Can edit>
            <Button variant="secondary" onClick={() => setRenaming(true)}><Pencil className="size-4" />Renommer</Button>
            <Button
              variant="ghost"
              className="text-red-600 hover:bg-red-50"
              onClick={() => confirm(`Supprimer « ${data.name} » et ses questions ?`) && removeTemplate.mutate()}
            >
              <Trash2 className="size-4" />Supprimer
            </Button>
          </Can>
        }
      />
      {mutationError && <div className="mb-4"><Alert>{mutationError.message}</Alert></div>}

      <div className="grid gap-6 lg:grid-cols-5">
        <Card className="lg:col-span-3">
          <div className="flex items-center justify-between border-b border-slate-200 px-5 py-3">
            <h2 className="text-sm font-semibold">Questions</h2>
            <Can edit><Button size="sm" onClick={() => setEditing('new')}><Plus className="size-4" />Ajouter une question</Button></Can>
          </div>
          {!questions.length ? (
            <EmptyState
              icon={<ClipboardList className="size-5" />}
              title="Aucune question pour le moment"
              description="Les candidats ne remplissent que les champs standard tant que vous n'ajoutez pas de questions."
            />
          ) : (
            <ul className="divide-y divide-slate-100">
              {questions.map((q, i) => (
                <li key={q.id} className="flex items-start gap-3 px-5 py-3">
                  <div className={canEdit ? 'flex flex-col' : 'hidden'}>
                    <button
                      className="rounded p-0.5 text-slate-500 hover:bg-slate-100 hover:text-slate-700 disabled:opacity-30"
                      disabled={i === 0 || move.isPending}
                      onClick={() => move.mutate({ index: i, dir: -1 })}
                      aria-label="Monter"
                    >
                      <ArrowUp className="size-3.5" />
                    </button>
                    <button
                      className="rounded p-0.5 text-slate-500 hover:bg-slate-100 hover:text-slate-700 disabled:opacity-30"
                      disabled={i === questions.length - 1 || move.isPending}
                      onClick={() => move.mutate({ index: i, dir: 1 })}
                      aria-label="Descendre"
                    >
                      <ArrowDown className="size-3.5" />
                    </button>
                  </div>
                  <div className="min-w-0 flex-1">
                    <p className="text-sm font-medium text-slate-900">
                      {q.title}
                      {q.required && <span className="ml-1 text-red-500">*</span>}
                    </p>
                    <div className="mt-1 flex flex-wrap items-center gap-1.5">
                      <Badge tone="violet">{questionTypeLabel(q.type)}</Badge>
                      {q.options.map((o) => <Badge key={o}>{o}</Badge>)}
                      {q.ideal_answer != null && <Badge tone="green">Notée · attendue : {idealLabel(q)}</Badge>}
                      {q.knockout && <Badge tone="red">Éliminatoire</Badge>}
                    </div>
                  </div>
                  {canEdit && <><button onClick={() => setEditing(q)} className="rounded-md p-1.5 text-slate-500 hover:bg-slate-100 hover:text-slate-900" title="Modifier">
                    <Pencil className="size-4" />
                  </button>
                  <button
                    onClick={() => confirm('Supprimer cette question ?') && removeQuestion.mutate(q.id)}
                    className="rounded-md p-1.5 text-slate-500 hover:bg-red-50 hover:text-red-600"
                    title="Supprimer"
                  >
                    <Trash2 className="size-4" />
                  </button></>}
                </li>
              ))}
            </ul>
          )}
        </Card>

        <div className="lg:col-span-2">
          <FormPreview questions={questions} />
        </div>
      </div>

      {editing && (
        <QuestionDialog
          templateId={id!}
          question={editing === 'new' ? null : editing}
          nextPosition={questions.length}
          onClose={() => setEditing(null)}
          onSaved={() => { refresh(); setEditing(null) }}
        />
      )}

      <Dialog
        open={renaming}
        onClose={() => setRenaming(false)}
        title="Renommer le questionnaire"
        footer={
          <>
            <Button variant="secondary" onClick={() => setRenaming(false)}>Annuler</Button>
            <Button type="submit" form="rename-template" loading={rename.isPending}>Enregistrer</Button>
          </>
        }
      >
        <form
          id="rename-template"
          onSubmit={(e) => { e.preventDefault(); rename.mutate(String(new FormData(e.currentTarget).get('name')).trim()) }}
        >
          <Field label="Nom du questionnaire" htmlFor="rename">
            <Input id="rename" name="name" defaultValue={data.name} autoFocus required />
          </Field>
        </form>
      </Dialog>
    </>
  )
}

const SCORABLE = ['yes_no', 'dropdown', 'multiple_choice', 'number']

/** Human summary of a question's ideal answer, for the list. */
function idealLabel(q: Question) {
  const v = q.ideal_answer
  if (typeof v === 'boolean') return v ? 'Oui' : 'Non'
  if (typeof v === 'number') return `≥ ${v}`
  if (Array.isArray(v)) return v.join(' / ')
  return ''
}

function QuestionDialog({ templateId, question, nextPosition, onClose, onSaved }: {
  templateId: string
  question: Question | null
  nextPosition: number
  onClose: () => void
  onSaved: () => void
}) {
  const [type, setType] = useState<string>(question?.type ?? 'short_text')
  const [optionsText, setOptionsText] = useState(question?.options.join('\n') ?? '')
  const initial = question?.ideal_answer
  const [idealBool, setIdealBool] = useState<'' | 'yes' | 'no'>(typeof initial === 'boolean' ? (initial ? 'yes' : 'no') : '')
  const [idealList, setIdealList] = useState<string[]>(Array.isArray(initial) ? (initial as string[]) : [])
  const [idealNumber, setIdealNumber] = useState(typeof initial === 'number' ? String(initial) : '')
  const [knockout, setKnockout] = useState(question?.knockout ?? false)
  const withOptions = questionHasOptions(type)
  const options = withOptions ? [...new Set(optionsText.split('\n').map((o) => o.trim()).filter(Boolean))] : []

  // ideal answer for the current type (null = this question does not count in the score)
  const ideal: Json | null =
    type === 'yes_no' ? (idealBool ? idealBool === 'yes' : null)
    : type === 'dropdown' || type === 'multiple_choice' ? (idealList.filter((o) => options.includes(o)).length ? idealList.filter((o) => options.includes(o)) : null)
    : type === 'number' ? (idealNumber.trim() === '' ? null : Number(idealNumber))
    : null

  const save = useMutation({
    mutationFn: async (values: { title: string; type: string; required: boolean; options: string[]; ideal_answer: Json | null; knockout: boolean }) =>
      question
        ? unwrap(await supabase.from('questions').update(values).eq('id', question.id))
        : unwrap(await supabase.from('questions').insert({ ...values, template_id: templateId, position: nextPosition })),
    onSuccess: onSaved,
  })

  function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    const f = new FormData(e.currentTarget)
    save.mutate({
      title: String(f.get('title')).trim(), type, required: f.get('required') === 'on', options,
      ideal_answer: ideal, knockout: ideal != null && knockout,
    })
  }

  return (
    <Dialog
      open
      onClose={onClose}
      size="lg"
      title={question ? 'Modifier la question' : 'Ajouter une question'}
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>Annuler</Button>
          <Button type="submit" form="question-form" loading={save.isPending}>{question ? 'Enregistrer' : 'Ajouter la question'}</Button>
        </>
      }
    >
      <form id="question-form" onSubmit={onSubmit} className="space-y-4">
        {save.error && <Alert>{save.error.message}</Alert>}
        <Field label="Question" htmlFor="q-title">
          <Input id="q-title" name="title" defaultValue={question?.title} placeholder="Combien de langues parlez-vous ?" autoFocus required />
        </Field>
        <Field label="Type de réponse" htmlFor="q-type">
          <Select id="q-type" value={type} onChange={(e) => setType(e.target.value as QuestionType)}>
            {QUESTION_TYPES.map((t) => <option key={t.value} value={t.value}>{t.label}</option>)}
          </Select>
        </Field>
        {withOptions && (
          <Field label="Réponses proposées" htmlFor="q-options" hint="Une réponse par ligne.">
            <Textarea
              id="q-options"
              rows={4}
              value={optionsText}
              onChange={(e) => setOptionsText(e.target.value)}
              placeholder={'Wolof\nFrançais\nAnglais'}
              required
            />
          </Field>
        )}
        <Checkbox name="required" defaultChecked={question?.required ?? true} label="Réponse obligatoire" />

        {SCORABLE.includes(type) && (
          <div className="space-y-3 rounded-lg border border-slate-200 bg-slate-50 p-4">
            <div>
              <p className="text-sm font-medium text-slate-800">Notation</p>
              <p className="text-xs text-slate-500">Indiquez la réponse attendue : la question comptera dans la note du candidat.</p>
            </div>
            {type === 'yes_no' && (
              <Field label="Réponse attendue" htmlFor="q-ideal">
                <Select id="q-ideal" value={idealBool} onChange={(e) => setIdealBool(e.target.value as '' | 'yes' | 'no')}>
                  <option value="">Non notée</option>
                  <option value="yes">Oui</option>
                  <option value="no">Non</option>
                </Select>
              </Field>
            )}
            {(type === 'dropdown' || type === 'multiple_choice') && (
              <fieldset>
                <legend className="mb-1.5 text-sm font-medium text-slate-700">
                  {type === 'dropdown' ? 'Réponses acceptées' : 'Réponses à cocher attendues'}
                </legend>
                {options.length ? (
                  <div className="flex flex-wrap gap-x-4 gap-y-2">
                    {options.map((o) => (
                      <Checkbox key={o} label={o} checked={idealList.includes(o)}
                        onChange={(e) => setIdealList(e.target.checked ? [...idealList, o] : idealList.filter((x) => x !== o))} />
                    ))}
                  </div>
                ) : <p className="text-xs text-slate-500">Ajoutez d'abord les réponses proposées.</p>}
                <p className="mt-1.5 text-xs text-slate-500">
                  {type === 'dropdown' ? 'Tous les points si le candidat choisit l\'une de ces réponses.' : 'Points en proportion des réponses attendues cochées.'} Ne cochez rien pour ne pas noter la question.
                </p>
              </fieldset>
            )}
            {type === 'number' && (
              <Field label="Valeur minimale" htmlFor="q-ideal-num" hint="Tous les points à partir de cette valeur, une partie en dessous. Laissez vide pour ne pas noter.">
                <Input id="q-ideal-num" type="number" step="any" value={idealNumber} onChange={(e) => setIdealNumber(e.target.value)} placeholder="Non notée" />
              </Field>
            )}
            <Checkbox
              label="Éliminatoire — signaler les candidats dont la réponse ne correspond pas"
              checked={ideal != null && knockout}
              disabled={ideal == null}
              onChange={(e) => setKnockout(e.target.checked)}
            />
          </div>
        )}
      </form>
    </Dialog>
  )
}

// ============================================================ preview

const STANDARD_FIELDS = ['Nom complet', 'E-mail', 'Téléphone', 'Ville', 'Expérience (années)', 'Compétences', 'CV']

function FormPreview({ questions }: { questions: Question[] }) {
  return (
    <Card className="p-5">
      <h2 className="text-sm font-semibold">Aperçu du formulaire</h2>
      <p className="mt-1 text-xs text-slate-500">Ce que verront les candidats en postulant.</p>
      <div className="mt-4 space-y-3 opacity-90">
        {STANDARD_FIELDS.map((f) => (
          <div key={f}>
            <p className="mb-1 text-xs font-medium text-slate-600">{f} <span className="text-red-500">*</span></p>
            <div className="h-8 rounded-md border border-slate-200 bg-slate-50" />
          </div>
        ))}
        {questions.map((q) => (
          <div key={q.id}>
            <p className="mb-1 text-xs font-medium text-slate-600">
              {q.title} {q.required && <span className="text-red-500">*</span>}
            </p>
            <PreviewControl q={q} />
          </div>
        ))}
        <Button size="sm" className="mt-2 w-full" disabled>Postuler</Button>
      </div>
    </Card>
  )
}

function PreviewControl({ q }: { q: Question }) {
  switch (q.type) {
    case 'long_text':
      return <div className="h-16 rounded-md border border-slate-200 bg-slate-50" />
    case 'yes_no':
      return <div className="flex gap-4 text-xs text-slate-600"><span>○ Oui</span><span>○ Non</span></div>
    case 'dropdown':
      return <div className="flex h-8 items-center rounded-md border border-slate-200 bg-slate-50 px-2 text-xs text-slate-500">— Choisir ({q.options.length} réponses) —</div>
    case 'multiple_choice':
      return <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-slate-600">{q.options.map((o) => <span key={o}>☐ {o}</span>)}</div>
    case 'file':
      return <div className="flex h-8 items-center rounded-md border border-dashed border-slate-300 px-2 text-xs text-slate-500">Choisir un fichier…</div>
    default:
      return <div className="h-8 rounded-md border border-slate-200 bg-slate-50" />
  }
}
