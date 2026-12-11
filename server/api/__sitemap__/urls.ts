import { isHuntEnabled } from '~/modules/hunt/const/config'
import { fetchPublishedSaasForSeo, groupByFacet } from '~/server/lib/seoData'

export default defineEventHandler(async (event) => {
  setResponseHeaders(event, {
    'Cache-Control': 'public, max-age=0, s-maxage=300, stale-while-revalidate=600',
    'CDN-Cache-Control': 'max-age=300, stale-while-revalidate=600',
    'Vercel-CDN-Cache-Control': 's-maxage=300, stale-while-revalidate=600'
  })

  const reservedSlugs = new Set(['categoria', 'pais', 'continente', 'proveedor', 'category', 'country', 'continent', 'provider'])

  // Mismas reglas que el ranking (publicado, no incógnito, con fecha) y paginación completa.
  let rows
  try {
    rows = await fetchPublishedSaasForSeo()
  } catch {
    throw createError({ statusCode: 500, message: 'Sitemap no disponible' })
  }
  const data = rows.map(row => ({ slug: row.slug, published_at: row.publishedAt }))

  let urls: any[] = []

  // Static bilingual routes
  const staticRoutes = [
    { es: '/herramientas', en: '/en/tools' },
    { es: '/saas/categoria', en: '/en/saas/category' },
    { es: '/saas/pais', en: '/en/saas/country' },
    { es: '/ranking', en: '/en/ranking' },
    { es: '/stats', en: '/en/stats' },
    { es: '/metodologia', en: '/en/methodology' },
    { es: '/herramientas/cuanto-vale-tu-saas', en: '/en/tools/how-much-is-your-saas-worth' },
    { es: '/herramientas/generador-de-facturas', en: '/en/tools/invoice-generator' },
    { es: '/herramientas/descargar-miniaturas-youtube', en: '/en/tools/youtube-thumbnail-downloader' },
    { es: '/saas/continente/america', en: '/en/saas/continent/america' },
    { es: '/saas/continente/europa', en: '/en/saas/continent/europa' },
    { es: '/saas/continente/asia', en: '/en/saas/continent/asia' }
  ]
  if (isHuntEnabled()) staticRoutes.push({ es: '/hunt', en: '/en/hunt' })

  for (const provider of ['stripe', 'mercadopago', 'whop', 'conekta', 'epayco', 'polar', 'dodo', 'paddle', 'revenuecat']) {
    staticRoutes.push({ es: `/saas/proveedor/${provider}`, en: `/en/saas/provider/${provider}` })
  }

  for (const route of staticRoutes) {
    const alternatives = [
      { hreflang: 'es', href: `https://www.factosaas.com${route.es}` },
      { hreflang: 'en', href: `https://www.factosaas.com${route.en}` },
      { hreflang: 'x-default', href: `https://www.factosaas.com${route.es}` }
    ]
    urls.push({ loc: route.es, alternatives })
    urls.push({ loc: route.en, alternatives })
  }

  // Landings de categoría y país: solo las que tienen al menos un SaaS listable.
  // lastmod = fecha de publicación más reciente de sus SaaS (saas_entries no tiene updated_at).
  for (const [slug, group] of groupByFacet(rows, 'categories')) {
    if (reservedSlugs.has(slug) || !group.rows.length) continue
    const alternatives = [
      { hreflang: 'es', href: `https://www.factosaas.com/saas/categoria/${slug}` },
      { hreflang: 'en', href: `https://www.factosaas.com/en/saas/category/${slug}` },
      { hreflang: 'x-default', href: `https://www.factosaas.com/saas/categoria/${slug}` }
    ]
    const lastmod = group.rows.map(r => r.publishedAt).filter(Boolean).sort().pop() ?? undefined
    urls.push({ loc: `/saas/categoria/${slug}`, lastmod, alternatives })
    urls.push({ loc: `/en/saas/category/${slug}`, lastmod, alternatives })
  }

  for (const [slug, group] of groupByFacet(rows, 'countries')) {
    if (reservedSlugs.has(slug) || !group.rows.length) continue
    const alternatives = [
      { hreflang: 'es', href: `https://www.factosaas.com/saas/pais/${slug}` },
      { hreflang: 'en', href: `https://www.factosaas.com/en/saas/country/${slug}` },
      { hreflang: 'x-default', href: `https://www.factosaas.com/saas/pais/${slug}` }
    ]
    const lastmod = group.rows.map(r => r.publishedAt).filter(Boolean).sort().pop() ?? undefined
    urls.push({ loc: `/saas/pais/${slug}`, lastmod, alternatives })
    urls.push({ loc: `/en/saas/country/${slug}`, lastmod, alternatives })
  }

  if (data) {
    for (const entry of data) {
      if (!entry.slug || reservedSlugs.has(entry.slug)) continue
      const esLoc = `/saas/${entry.slug}`
      const enLoc = `/en/saas/${entry.slug}`
      const alternatives = [
        { hreflang: 'es', href: `https://www.factosaas.com${esLoc}` },
        { hreflang: 'en', href: `https://www.factosaas.com${enLoc}` },
        { hreflang: 'x-default', href: `https://www.factosaas.com${esLoc}` }
      ]

      urls.push({
        loc: esLoc,
        lastmod: entry.published_at ?? undefined,
        alternatives
      })
      urls.push({
        loc: enLoc,
        lastmod: entry.published_at ?? undefined,
        alternatives
      })
    }
  }

  return urls
})
