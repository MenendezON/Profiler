/** /sitemap.xml : pages publiques, pages carrières et offres publiées (mis à jour automatiquement). */
import { escapeXml, rpc } from './_lib/supabase.js'

interface Entry { slug: string; updated_at: string | null; openings: Array<{ id: string; updated_at: string }> }

export async function GET(request: Request) {
  const origin = new URL(request.url).origin
  const companies = (await rpc<Entry[]>('get_sitemap').catch(() => null)) ?? []
  const urls: Array<{ loc: string; lastmod?: string | null; priority: string }> = [
    { loc: `${origin}/signup`, priority: '0.6' },
    { loc: `${origin}/login`, priority: '0.3' },
    { loc: `${origin}/privacy`, priority: '0.2' },
    { loc: `${origin}/terms`, priority: '0.2' },
  ]
  for (const c of companies) {
    urls.push({ loc: `${origin}/careers/${c.slug}`, lastmod: c.updated_at, priority: '0.8' })
    for (const o of c.openings) urls.push({ loc: `${origin}/careers/${c.slug}/jobs/${o.id}`, lastmod: o.updated_at, priority: '0.9' })
  }
  const body = `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${urls.map((u) => `  <url><loc>${escapeXml(u.loc)}</loc>${u.lastmod ? `<lastmod>${u.lastmod.slice(0, 10)}</lastmod>` : ''}<priority>${u.priority}</priority></url>`).join('\n')}
</urlset>
`
  return new Response(body, { headers: { 'Content-Type': 'application/xml; charset=utf-8', 'Cache-Control': 'public, max-age=0, s-maxage=3600, stale-while-revalidate=86400' } })
}
