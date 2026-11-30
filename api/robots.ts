/** /robots.txt : seules les pages publiques sont à indexer ; le sitemap pointe vers le domaine courant. */
export function GET(request: Request) {
  const origin = new URL(request.url).origin
  const body = `# Profiler — seules les pages publiques sont à indexer.
User-agent: *
Allow: /careers/
Allow: /signup
Allow: /privacy
Allow: /terms
Allow: /api/og
Disallow: /dashboard
Disallow: /openings
Disallow: /applications
Disallow: /interviews
Disallow: /reports
Disallow: /settings
Disallow: /invite/
Disallow: /api/

Sitemap: ${origin}/sitemap.xml
`
  return new Response(body, { headers: { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'public, max-age=3600, s-maxage=86400' } })
}
