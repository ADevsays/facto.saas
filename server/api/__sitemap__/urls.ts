import { supabase } from '~/server/lib/supabase'
import { isHuntEnabled } from '~/modules/hunt/const/config'

export default defineEventHandler(async (event) => {
  setResponseHeaders(event, {
    'Cache-Control': 'public, max-age=0, s-maxage=300, stale-while-revalidate=600',
    'CDN-Cache-Control': 'max-age=300, stale-while-revalidate=600',
    'Vercel-CDN-Cache-Control': 's-maxage=300, stale-while-revalidate=600'
  })

  const reservedSlugs = new Set(['categoria', 'pais', 'continente', 'proveedor', 'category', 'country', 'continent', 'provider'])

  // Paginación completa (no se trunca a 1000) con orden estable: published_at y luego id.
  const PAGE_SIZE = 1000
  const data: { slug: string | null, published_at: string | null }[] = []
  for (let from = 0; ; from += PAGE_SIZE) {
    const { data: page, error } = await supabase
      .from('saas_entries')
      .select('id, slug, published_at')
      .eq('status', 'published')
      .not('is_incognito', 'is', true)
      .not('published_at', 'is', null)
      .order('published_at', { ascending: false })
      .order('id', { ascending: true })
      .range(from, from + PAGE_SIZE - 1)

    if (error) throw createError({ statusCode: 500, message: 'Sitemap no disponible' })
    const chunk = page ?? []
    data.push(...chunk)
    if (chunk.length < PAGE_SIZE) break
  }

  let urls: any[] = []

  // Static bilingual routes
  const staticRoutes = [
    { es: '/herramientas', en: '/en/tools' },
    { es: '/saas/categoria', en: '/en/saas/category' },
    { es: '/saas/pais', en: '/en/saas/country' },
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
