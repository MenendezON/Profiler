/**
 * Validation des formulaires, au plus près de l'erreur.
 *
 * Les règles restent celles du HTML (required, type="email", minLength, min/max,
 * pattern, setCustomValidity…). Ce module remplace simplement les bulles natives
 * du navigateur par un message en français affiché sous le champ (composant
 * <Field>), marque le champ en `aria-invalid`, place le curseur sur la première
 * erreur et efface le message dès que la saisie devient correcte.
 */

type Control = HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement

const errors = new Map<string, string>()
const listeners = new Set<() => void>()
const emit = () => listeners.forEach((l) => l())

export const fieldErrors = {
  get: (id: string) => errors.get(id),
  subscribe(listener: () => void) {
    listeners.add(listener)
    return () => void listeners.delete(listener)
  },
  set(el: Control, message: string | null) {
    if (!el.id) return
    const describedBy = new Set((el.getAttribute('aria-describedby') ?? '').split(' ').filter(Boolean))
    if (message) {
      errors.set(el.id, message)
      el.setAttribute('aria-invalid', 'true')
      describedBy.add(`${el.id}-error`)
    } else {
      errors.delete(el.id)
      el.removeAttribute('aria-invalid')
      describedBy.delete(`${el.id}-error`)
    }
    if (describedBy.size) el.setAttribute('aria-describedby', [...describedBy].join(' '))
    else el.removeAttribute('aria-describedby')
    emit()
  },
  clear() {
    if (!errors.size) return
    errors.forEach((_, id) => document.getElementById(id)?.removeAttribute('aria-invalid'))
    errors.clear()
    emit()
  },
}

const isControl = (t: EventTarget | null): t is Control =>
  t instanceof HTMLInputElement || t instanceof HTMLSelectElement || t instanceof HTMLTextAreaElement

/** Message en français pour l'état de validité d'un champ. */
export function messageFor(el: Control): string | null {
  const v = el.validity
  if (v.valid) return null
  if (v.customError) return el.validationMessage
  const type = el instanceof HTMLInputElement ? el.type : el.tagName.toLowerCase()
  if (v.valueMissing) {
    if (type === 'checkbox') return 'Cochez cette case pour continuer.'
    if (type === 'radio') return 'Choisissez une réponse.'
    if (type === 'file') return 'Ajoutez un fichier.'
    if (type === 'select') return 'Choisissez une option dans la liste.'
    return 'Ce champ est obligatoire.'
  }
  if (v.typeMismatch) {
    if (type === 'email') return 'Adresse e-mail invalide (exemple : prenom.nom@entreprise.com).'
    if (type === 'url') return 'Adresse web invalide (exemple : https://www.entreprise.com).'
    return 'Format invalide.'
  }
  if (v.badInput) return type === 'number' ? 'Saisissez un nombre.' : 'Valeur invalide.'
  if (v.tooShort && 'minLength' in el) return `${el.minLength} caractères minimum (vous en avez saisi ${el.value.length}).`
  if (v.tooLong && 'maxLength' in el) return `${el.maxLength} caractères maximum (vous en avez saisi ${el.value.length}).`
  if (v.rangeUnderflow && el instanceof HTMLInputElement) {
    return type === 'date' || type === 'datetime-local' ? `La date doit être postérieure au ${fmtDate(el.min)}.` : `La valeur minimale est ${el.min}.`
  }
  if (v.rangeOverflow && el instanceof HTMLInputElement) {
    return type === 'date' || type === 'datetime-local' ? `La date doit être antérieure au ${fmtDate(el.max)}.` : `La valeur maximale est ${el.max}.`
  }
  if (v.stepMismatch) return 'Saisissez un nombre entier.'
  if (v.patternMismatch) return el.title || 'Le format saisi est incorrect.'
  return el.validationMessage || 'Valeur invalide.'
}

function fmtDate(value: string) {
  const d = new Date(value)
  return Number.isNaN(d.getTime()) ? value : d.toLocaleDateString('fr-FR')
}

let focusedThisRound = false

let installed = false
export function installFormValidation() {
  if (installed || typeof document === 'undefined') return
  installed = true

  // Le navigateur déclenche « invalid » sur chaque champ fautif avant de bloquer l'envoi.
  document.addEventListener('invalid', (e) => {
    const el = e.target
    if (!isControl(el) || !el.id) return // sans id, on laisse la bulle native
    e.preventDefault()
    fieldErrors.set(el, messageFor(el))
    if (!focusedThisRound) {
      focusedThisRound = true
      el.focus({ preventScroll: true })
      el.scrollIntoView({ block: 'center', behavior: 'smooth' })
      setTimeout(() => { focusedThisRound = false }, 0)
    }
  }, true)

  // Dès que la saisie est corrigée, le message disparaît (ou se met à jour).
  const revalidate = (e: Event) => {
    const el = e.target
    if (!isControl(el) || !el.id || !errors.has(el.id)) return
    fieldErrors.set(el, messageFor(el))
  }
  document.addEventListener('input', revalidate, true)
  document.addEventListener('change', revalidate, true)

  // En quittant un champ rempli, on signale tout de suite une erreur de format.
  document.addEventListener('focusout', (e) => {
    const el = e.target
    if (!isControl(el) || !el.id || el.type === 'file' || el.type === 'checkbox') return
    if (el.value !== '' && !el.validity.valid) fieldErrors.set(el, messageFor(el))
  }, true)

  // Un envoi accepté efface les erreurs restantes du formulaire.
  document.addEventListener('submit', (e) => {
    const form = e.target
    if (!(form instanceof HTMLFormElement)) return
    for (const el of Array.from(form.elements)) if (isControl(el) && el.id && errors.has(el.id)) fieldErrors.set(el, null)
  }, true)
}
