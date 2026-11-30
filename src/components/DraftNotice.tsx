import { History } from 'lucide-react'

/** Signale qu'une saisie non envoyée a été restaurée, avec la possibilité de repartir de zéro. */
export function DraftNotice({ restoredAt, onDiscard }: { restoredAt: number | null; onDiscard: () => void }) {
  if (!restoredAt) return null
  const time = new Date(restoredAt).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' })
  return (
    <div role="status" className="flex flex-wrap items-center gap-2 rounded-lg border border-sky-200 bg-sky-50 px-3 py-2 text-sm text-sky-800">
      <History className="size-4 shrink-0" aria-hidden />
      <span className="flex-1">Nous avons restauré votre saisie non envoyée de {time}.</span>
      <button type="button" className="font-medium underline-offset-2 hover:underline" onClick={() => { onDiscard(); window.location.reload() }}>
        Repartir de zéro
      </button>
    </div>
  )
}
