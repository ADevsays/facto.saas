import { fetchPublishedSaasForSeo } from '~/server/lib/seoData'
import { buildLlmsFullTxt } from '~/server/lib/llmsText'

// Lista completa de perfiles publicados para agentes y buscadores de IA. Cache 1 h.
export default defineEventHandler(async (event) => {
  setResponseHeaders(event, {
    'Content-Type': 'text/markdown; charset=utf-8',
    'Cache-Control': 'public, max-age=0, s-maxage=3600, stale-while-revalidate=86400',
    'CDN-Cache-Control': 'max-age=3600, stale-while-revalidate=86400',
    'Vercel-CDN-Cache-Control': 's-maxage=3600, stale-while-revalidate=86400'
  })

  try {
    return buildLlmsFullTxt(await fetchPublishedSaasForSeo())
  } catch {
    throw createError({ statusCode: 500, message: 'llms-full.txt no disponible' })
  }
})
