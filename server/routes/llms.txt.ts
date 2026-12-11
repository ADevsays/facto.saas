import { fetchPublishedSaasForSeo } from '~/server/lib/seoData'
import { buildLlmsTxt } from '~/server/lib/llmsText'

// Resumen para modelos de lenguaje y buscadores de IA. Generado desde la BD, cache 1 h.
export default defineEventHandler(async (event) => {
  setResponseHeaders(event, {
    'Content-Type': 'text/markdown; charset=utf-8',
    'Cache-Control': 'public, max-age=0, s-maxage=3600, stale-while-revalidate=86400',
    'CDN-Cache-Control': 'max-age=3600, stale-while-revalidate=86400',
    'Vercel-CDN-Cache-Control': 's-maxage=3600, stale-while-revalidate=86400'
  })

  try {
    return buildLlmsTxt(await fetchPublishedSaasForSeo())
  } catch {
    throw createError({ statusCode: 500, message: 'llms.txt no disponible' })
  }
})
