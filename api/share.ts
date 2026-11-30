/**
 * Pages publiques (offre, page carrières) servies avec leurs balises de partage.
 *
 * Les réseaux sociaux (WhatsApp, LinkedIn, Facebook, X…) n'exécutent pas le
 * JavaScript : on renvoie donc la page de l'application avec, déjà dans le
 * <head>, le titre, la description et l'image d'aperçu propres à l'offre.
 * Réécriture dans vercel.json : /careers/:slug(/jobs/:id) → /api/share
 */
import { escapeHtml, rpc, SLUG, summarize, UUID, type CareersPage, type PublicOpening } from './_lib/supabase.js'

let shell: { html: string; at: number } | null = null

async function appShell(origin: string) {
  if (shell && Date.now() - shell.at < 60_000) return shell.html
  const res = await fetch(`${origin}/index.html`)
  shell = { html: await res.text(), at: Date.now() }
  return shell.html
}

interface Meta { title: string; description: string; url: string; image: string; type: string; noindex?: boolean; jsonLd?: unknown }

function render(html: string, m: Meta) {
  const tags = [
    `<title>${escapeHtml(m.title)}</title>`,
    `<meta name="description" content="${escapeHtml(m.description)}" />`,
    `<meta name="robots" content="${m.noindex ? 'noindex, nofollow' : 'index, follow'}" />`,
    `<link rel="canonical" href="${escapeHtml(m.url)}" />`,
    `<meta property="og:type" content="${m.type}" />`,
    `<meta property="og:site_name" content="Profiler" />`,
    `<meta property="og:locale" content="fr_FR" />`,
    `<meta property="og:title" content="${escapeHtml(m.title)}" />`,
    `<meta property="og:description" content="${escapeHtml(m.description)}" />`,
    `<meta property="og:url" content="${escapeHtml(m.url)}" />`,
    `<meta property="og:image" content="${escapeHtml(m.image)}" />`,
    `<meta property="og:image:width" content="1200" />`,
    `<meta property="og:image:height" content="630" />`,
    `<meta property="og:image:alt" content="${escapeHtml(m.title)}" />`,
    `<meta name="twitter:card" content="summary_large_image" />`,
    `<meta name="twitter:title" content="${escapeHtml(m.title)}" />`,
    `<meta name="twitter:description" content="${escapeHtml(m.description)}" />`,
    `<meta name="twitter:image" content="${escapeHtml(m.image)}" />`,
    m.jsonLd ? `<script type="application/ld+json">${JSON.stringify(m.jsonLd).replace(/</g, '\\u003c')}</script>` : '',
  ].join('\n    ')
  return html.replace(/<!--app-meta-->[\s\S]*?<!--\/app-meta-->/, `<!--app-meta-->\n    ${tags}\n    <!--/app-meta-->`)
}

const TYPE: Record<string, string> = { CDI: 'FULL_TIME', CDD: 'TEMPORARY', Stage: 'INTERN', Prestation: 'CONTRACTOR' }

export async function GET(request: Request) {
  const url = new URL(request.url)
  const origin = url.origin
  const slug = url.searchParams.get('slug') ?? ''
  const id = url.searchParams.get('id')
  const html = await appShell(origin)
  const headers = { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'public, max-age=0, s-maxage=300, stale-while-revalidate=86400' }

  if (!SLUG.test(slug) || (id && !UUID.test(id))) {
    return new Response(render(html, { title: 'Page introuvable · Profiler', description: 'Cette page n’existe pas.', url: url.href, image: `${origin}/og-image.png`, type: 'website', noindex: true }), { status: 404, headers })
  }

  if (id) {
    const data = await rpc<PublicOpening>('get_public_opening', { p_slug: slug, p_opening_id: id }).catch(() => null)
    const pageUrl = `${origin}/careers/${slug}/jobs/${id}`
    if (!data) {
      return new Response(render(html, { title: 'Offre indisponible · Profiler', description: 'Cette offre a été pourvue ou fermée.', url: pageUrl, image: `${origin}/og-image.png`, type: 'website', noindex: true }), { status: 404, headers })
    }
    const { company, opening } = data
    const place = opening.location ? `${opening.location.city}, ${opening.location.country}` : opening.remote ? 'Télétravail' : ''
    const description = (opening.is_open ? '' : 'Candidatures closes. ') + summarize(opening.description) ||
      `${company.name} recrute : ${opening.title} (${[opening.type, place].filter(Boolean).join(', ')}). Postulez en ligne en quelques minutes.`
    return new Response(render(html, {
      title: `${opening.title} — ${company.name} recrute`,
      description,
      url: pageUrl,
      image: `${origin}/api/og?slug=${encodeURIComponent(slug)}&id=${encodeURIComponent(id)}`,
      type: 'article',
      noindex: !opening.is_open, // candidatures closes : on ne la propose plus aux moteurs
      // Offre d'emploi structurée pour Google Emplois
      jsonLd: {
        '@context': 'https://schema.org', '@type': 'JobPosting',
        title: opening.title, description: opening.description || description,
        datePosted: opening.created_at, employmentType: TYPE[opening.type] ?? 'OTHER',
        ...(opening.closes_at ? { validThrough: `${opening.closes_at}T23:59:59Z` } : {}),
        identifier: { '@type': 'PropertyValue', name: company.name, value: opening.code },
        hiringOrganization: { '@type': 'Organization', name: company.name, ...(company.website ? { sameAs: company.website } : {}) },
        ...(opening.location ? { jobLocation: { '@type': 'Place', address: { '@type': 'PostalAddress', addressLocality: opening.location.city, addressCountry: opening.location.country } } } : {}),
        ...(opening.remote ? { jobLocationType: 'TELECOMMUTE' } : {}),
        directApply: true,
      },
    }), { headers })
  }

  const data = await rpc<CareersPage>('get_careers_page', { p_slug: slug }).catch(() => null)
  const pageUrl = `${origin}/careers/${slug}`
  if (!data) {
    return new Response(render(html, { title: 'Page carrières introuvable · Profiler', description: 'Vérifiez le lien reçu.', url: pageUrl, image: `${origin}/og-image.png`, type: 'website', noindex: true }), { status: 404, headers })
  }
  const n = data.openings.length
  return new Response(render(html, {
    title: `Carrières chez ${data.company.name} · ${n} poste${n > 1 ? 's' : ''} ouvert${n > 1 ? 's' : ''}`,
    description: n
      ? `Rejoignez ${data.company.name} : ${data.openings.slice(0, 3).map((o) => o.title).join(', ')}${n > 3 ? '…' : ''}. Postulez en ligne.`
      : `Découvrez les opportunités chez ${data.company.name}.`,
    url: pageUrl,
    image: `${origin}/api/og?slug=${encodeURIComponent(slug)}`,
    type: 'website',
  }), { headers })
}
