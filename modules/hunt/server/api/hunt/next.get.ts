import { supabase } from '~/server/lib/supabase'
import { requireHunt } from '../../utils/http'
import { getPublicLogoUrl } from '~/server/utils/public-logo'
import { MORE_STARTUPS_POOL_SIZE, type MoreStartupItem } from '../../../utils/more-startups'

// Reserva de candidatas de "Mira más startups": las mejores del ranking de Hunt, igual para TODOS los visitantes.
// No depende del usuario ni de la startup que se mira (la elección y el azar se resuelven en el navegador con una
// semilla estable), así la respuesta es idéntica para todos y se sirve desde la caché del CDN de Vercel:
// una consulta a Supabase cada pocos minutos en total, no una por visita. Dentro de una instancia caliente, además,
// una caché en memoria con petición compartida evita consultas repetidas si el CDN aún no tiene la respuesta.
const MEMORY_TTL_MS = 5 * 60_000
let memory: { at: number; items: MoreStartupItem[] } | null = null
let inFlight: Promise<MoreStartupItem[]> | null = null

async function loadPool(): Promise<MoreStartupItem[]> {
  const { data, error } = await supabase.from('hunt_entries')
    .select('saas_id,vote_score,saas_entries!inner(id,slug,name,logo_url,website_url,status,is_incognito,views,categories!saas_categories(name))')
    .eq('status', 'published').eq('saas_entries.status', 'published').eq('saas_entries.is_incognito', false)
    .order('vote_score', { ascending: false }).order('upvotes_count', { ascending: false })
    .order('rating_average', { ascending: false, nullsFirst: false }).order('launched_at', { ascending: true }).order('id', { ascending: true })
    .limit(MORE_STARTUPS_POOL_SIZE)
  if (error) throw createError({ statusCode: 503, statusMessage: 'Hunt ranking unavailable' })
  return (data || []).map((row: any) => {
    const saas = Array.isArray(row.saas_entries) ? row.saas_entries[0] : row.saas_entries
    const category = Array.isArray(saas.categories) ? saas.categories[0] : saas.categories
    return { id: saas.id, slug: saas.slug, name: saas.name || '', logoUrl: getPublicLogoUrl(saas.logo_url), websiteUrl: saas.website_url, category: category?.name || '', score: row.vote_score, views: Number(saas.views) || 0 }
  })
}

export default defineEventHandler(async (event) => {
  requireHunt(event)
  if (!memory || Date.now() - memory.at > MEMORY_TTL_MS) {
    inFlight ??= loadPool().finally(() => { inFlight = null })
    memory = { at: Date.now(), items: await inFlight }
  }
  // Solo en respuestas correctas: un error nunca debe quedar cacheado.
  setResponseHeaders(event, {
    'Cache-Control': 'public, max-age=300, s-maxage=600, stale-while-revalidate=86400',
    'CDN-Cache-Control': 'max-age=600, stale-while-revalidate=86400',
    'Vercel-CDN-Cache-Control': 's-maxage=600, stale-while-revalidate=86400'
  })
  return { items: memory.items }
})
