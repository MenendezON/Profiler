import { useCallback, useEffect, useRef, useState } from 'react'
import { useAuth } from './auth'
import { DRAFT_PREFIX, SAVE_DRAFTS_EVENT } from './session'

type Values = Record<string, string | string[] | boolean>
interface Draft { user: string | null; savedAt: number; values: Values }

const MAX_AGE = 24 * 60 * 60 * 1000
const SKIP = new Set(['password', 'file', 'hidden', 'submit', 'button'])

function collect(form: HTMLFormElement): Values {
  const values: Values = {}
  for (const el of Array.from(form.elements)) {
    if (!(el instanceof HTMLInputElement || el instanceof HTMLSelectElement || el instanceof HTMLTextAreaElement)) continue
    if (!el.name || el.disabled || SKIP.has(el.type) || el.dataset.noDraft !== undefined) continue
    if (el instanceof HTMLInputElement && el.type === 'checkbox') {
      const group = form.querySelectorAll(`input[type="checkbox"][name="${CSS.escape(el.name)}"]`)
      if (group.length > 1) {
        const list = (values[el.name] as string[] | undefined) ?? []
        if (el.checked) list.push(el.value)
        values[el.name] = list
      } else values[el.name] = el.checked
    } else if (el instanceof HTMLInputElement && el.type === 'radio') {
      if (el.checked) values[el.name] = el.value
    } else if (el instanceof HTMLSelectElement && el.multiple) {
      values[el.name] = Array.from(el.selectedOptions).map((o) => o.value)
    } else values[el.name] = el.value
  }
  return values
}

/** Écrit une valeur comme le ferait l'utilisateur, pour que React (champs contrôlés ou non) la prenne en compte. */
function setNative(el: HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement, value: string) {
  const proto = Object.getPrototypeOf(el)
  Object.getOwnPropertyDescriptor(proto, 'value')?.set?.call(el, value)
  el.dispatchEvent(new Event(el instanceof HTMLSelectElement ? 'change' : 'input', { bubbles: true }))
}

function apply(form: HTMLFormElement, values: Values) {
  for (const [name, value] of Object.entries(values)) {
    const nodes = form.querySelectorAll<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>(`[name="${CSS.escape(name)}"]`)
    nodes.forEach((el) => {
      if (el instanceof HTMLInputElement && (el.type === 'checkbox' || el.type === 'radio')) {
        const want = typeof value === 'boolean' ? value : Array.isArray(value) ? value.includes(el.value) : value === el.value
        if (el.checked !== want) el.click()
      } else if (typeof value === 'string' && el.value !== value) setNative(el, value)
    })
  }
}

/**
 * Conserve la saisie d'un formulaire dans l'onglet (sessionStorage) : elle survit à
 * une déconnexion pour inactivité, à une expiration de session ou à un rechargement.
 * Les mots de passe et les fichiers ne sont jamais enregistrés.
 */
export function useFormDraft(key: string, { enabled = true }: { enabled?: boolean } = {}) {
  // Ref « callback » : les effets se déclenchent quand le formulaire apparaît (après un chargement).
  const [form, ref] = useState<HTMLFormElement | null>(null)
  const { session } = useAuth()
  const user = session?.user.id ?? null
  const storageKey = DRAFT_PREFIX + key
  const [restoredAt, setRestoredAt] = useState<number | null>(null)
  const dirty = useRef(false)

  const save = useCallback(() => {
    if (!form || !enabled || !dirty.current) return
    const draft: Draft = { user, savedAt: Date.now(), values: collect(form) }
    try { sessionStorage.setItem(storageKey, JSON.stringify(draft)) } catch { /* quota */ }
  }, [enabled, form, storageKey, user])

  const clear = useCallback(() => {
    dirty.current = false
    try { sessionStorage.removeItem(storageKey) } catch { /* ignore */ }
    setRestoredAt(null)
  }, [storageKey])

  // Restauration, une fois le formulaire affiché et ses valeurs initiales posées.
  useEffect(() => {
    if (!enabled || !form) return
    let draft: Draft | null = null
    try { draft = JSON.parse(sessionStorage.getItem(storageKey) ?? 'null') } catch { draft = null }
    if (!draft || draft.user !== user || Date.now() - draft.savedAt > MAX_AGE) return
    const values = draft.values
    const savedAt = draft.savedAt
    const t = setTimeout(() => {
      const current = collect(form)
      if (JSON.stringify(current) === JSON.stringify(values)) return
      apply(form, values)
      dirty.current = true
      setRestoredAt(savedAt)
    }, 50)
    return () => clearTimeout(t)
  }, [enabled, form, storageKey, user])

  // Enregistrement au fil de la saisie, avant une déconnexion forcée et à la fermeture de l'onglet.
  useEffect(() => {
    if (!form || !enabled) return
    let t: ReturnType<typeof setTimeout>
    const onInput = (e: Event) => {
      if (e.isTrusted) dirty.current = true // seule une vraie saisie crée un brouillon
      clearTimeout(t)
      t = setTimeout(save, 400)
    }
    form.addEventListener('input', onInput)
    form.addEventListener('change', onInput)
    window.addEventListener(SAVE_DRAFTS_EVENT, save)
    window.addEventListener('pagehide', save)
    return () => {
      clearTimeout(t)
      form.removeEventListener('input', onInput)
      form.removeEventListener('change', onInput)
      window.removeEventListener(SAVE_DRAFTS_EVENT, save)
      window.removeEventListener('pagehide', save)
    }
  }, [enabled, form, save])

  return { ref, restoredAt, clear }
}
