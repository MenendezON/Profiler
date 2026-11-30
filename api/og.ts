/**
 * Image d'aperçu générée pour chaque offre (et chaque page carrières) :
 * /api/og?slug=<entreprise>&id=<offre>
 */
import { pngResponse, renderPng } from './_lib/render.js'
import { card } from './_lib/card.js'
import { rpc, SLUG, UUID, type CareersPage, type PublicOpening } from './_lib/supabase.js'

const CACHE = 'public, max-age=3600, s-maxage=86400, stale-while-revalidate=604800'

export async function GET(request: Request) {
  const url = new URL(request.url)
  const slug = url.searchParams.get('slug') ?? ''
  const id = url.searchParams.get('id')
  if (!SLUG.test(slug) || (id && !UUID.test(id))) return Response.redirect(`${url.origin}/og-image.png`, 302)

  if (id) {
    const data = await rpc<PublicOpening>('get_public_opening', { p_slug: slug, p_opening_id: id }).catch(() => null)
    if (!data) return Response.redirect(`${url.origin}/og-image.png`, 302)
    const { company, opening } = data
    return pngResponse(await renderPng(card({
      initial: company.name.trim()[0]?.toUpperCase() ?? 'P',
      eyebrow: `${company.name} recrute`,
      title: opening.title,
      details: [
        opening.type,
        opening.location ? `${opening.location.city}, ${opening.location.country}` : '',
        opening.remote ? 'Télétravail possible' : '',
        opening.experience,
      ].filter(Boolean),
      footer: 'Postulez en ligne en quelques minutes',
    }), 1200, 630), CACHE)
  }

  const data = await rpc<CareersPage>('get_careers_page', { p_slug: slug }).catch(() => null)
  if (!data) return Response.redirect(`${url.origin}/og-image.png`, 302)
  const n = data.openings.length
  return pngResponse(await renderPng(card({
    initial: data.company.name.trim()[0]?.toUpperCase() ?? 'P',
    eyebrow: 'Page carrières',
    title: `Rejoignez ${data.company.name}`,
    details: [n ? `${n} poste${n > 1 ? 's' : ''} ouvert${n > 1 ? 's' : ''}` : 'Candidatures spontanées bientôt', ...new Set(data.openings.map((o) => o.location?.city).filter(Boolean) as string[])].slice(0, 4),
    footer: 'Découvrez nos offres et postulez en ligne',
  }), 1200, 630), CACHE)
}
