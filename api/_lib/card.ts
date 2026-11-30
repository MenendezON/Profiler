/** Image d'aperçu 1200×630 aux couleurs de Profiler (rouge #E32624, ardoise #333D46, design plat). */
import { createElement as h, type ReactElement } from 'react'

const RED = '#E32624'
const SLATE = '#333D46'

export interface CardData {
  eyebrow: string // ex. « Fabrimétal Sénégal recrute »
  title: string
  details: string[] // ex. ['CDI', 'Dakar, Sénégal', 'Télétravail possible']
  footer: string
  initial: string
}

const div = (style: Record<string, unknown>, ...children: unknown[]) => h('div', { style: { display: 'flex', ...style } }, ...(children as ReactElement[]))

export function card({ eyebrow, title, details, footer, initial }: CardData): ReactElement {
  if (title.length > 90) title = `${title.slice(0, 87).replace(/\s+\S*$/, '')}…`
  const size = title.length > 60 ? 60 : title.length > 36 ? 72 : 84
  return div({ width: '100%', height: '100%', backgroundColor: SLATE }, div(
    { flexGrow: 1, color: 'white', flexDirection: 'column', margin: '64px 72px', fontFamily: 'Inter' },
    div({ alignItems: 'center', gap: 20 },
      div({ width: 72, height: 72, backgroundColor: RED, borderRadius: 12, alignItems: 'center', justifyContent: 'center', fontSize: 40, fontWeight: 700 }, initial),
      div({ fontSize: 32, color: '#C3C9CF' }, eyebrow),
    ),
    div({ width: 96, height: 8, backgroundColor: RED, marginTop: 48 }),
    div({ fontSize: size, fontWeight: 700, lineHeight: 1.1, marginTop: 28, maxWidth: 1040 }, title),
    div({ marginTop: 32, gap: 16, flexWrap: 'wrap' },
      ...details.map((d) => div({ fontSize: 28, padding: '10px 22px', borderRadius: 999, border: '2px solid #67727D', color: '#ECEEF0' }, d)),
    ),
    div({ flexGrow: 1 }),
    div({ alignItems: 'center', justifyContent: 'space-between' },
      div({ fontSize: 28, color: '#C3C9CF' }, footer),
      div({ alignItems: 'center', gap: 14, fontSize: 30, fontWeight: 700 },
        div({ width: 44, height: 44, backgroundColor: RED, borderRadius: 8, alignItems: 'center', justifyContent: 'center', fontSize: 26 }, 'P'),
        'Profiler',
      ),
    ),
  ))
}
