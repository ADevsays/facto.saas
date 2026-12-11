import { supabase } from '~/server/lib/supabase'
import { getPublicLogoUrl } from '~/server/utils/public-logo'
import { requireHunt } from '../../utils/http'

// Últimos lanzamientos de Hunt para la home: los más recientes, igual para TODOS los visitantes.
// No depende del usuario (sin cookie ni sesión), así la respuesta se sirve desde la caché del CDN de Vercel:
// una consulta a Supabase cada pocos minutos en total, no una por visita. Dentro de una instancia caliente,
// una caché en memoria con petición compartida evita consultas repetidas si el CDN aún no tiene la respuesta.
const LATEST_COUNT = 6
const MEMORY_TTL_MS = 60_000

interface LatestLaunch {
  entryId: string
  position: number
  saasId: string
  slug: string
  name: string
  logoUrl: string | null
  websiteUrl: string | null
  tagline: string
  category: string
  categorySlug: string
  launchDate: string
  score: number
  upvotes: number
  downvotes: number
  viewerVote: 0
  ratingAverage: number | null
  ratingCount: number
  commentsCount: number
  founderName: string | null
  founderAvatarUrl: string | null
}

let memory: { at: number; items: LatestLaunch[] } | null = null
let inFlight: Promise<LatestLaunch[]> | null = null

async function loadLatest(): Promise<LatestLaunch[]> {
  const { data, error } = await supabase.from('hunt_entries')
    .select('id,saas_id,tagline,launch_date,upvotes_count,downvotes_count,vote_score,rating_average,rating_count,comments_count,saas_entries!inner(id,slug,name,logo_url,website_url,status,is_incognito,founder_name,founder:founders!saas_entries_founder_id_fkey(id,name,avatar_url),categories!saas_categories(name,slug))')
    .eq('status', 'published').eq('saas_entries.status', 'published').eq('saas_entries.is_incognito', false)
    .order('launch_date', { ascending: false }).order('launched_at', { ascending: false }).order('id', { ascending: false })
    .limit(LATEST_COUNT)
  if (error) throw createError({ statusCode: 503, statusMessage: 'Hunt launches unavailable' })
  return (data || []).map((row: any, index: number) => {
    const saas = Array.isArray(row.saas_entries) ? row.saas_entries[0] : row.saas_entries
    const category = Array.isArray(saas.categories) ? saas.categories[0] : saas.categories
    const founder = Array.isArray(saas.founder) ? saas.founder[0] : saas.founder
    return {
      entryId: row.id, position: index + 1, saasId: row.saas_id, slug: saas.slug, name: saas.name || '',
      logoUrl: getPublicLogoUrl(saas.logo_url), websiteUrl: saas.website_url, tagline: row.tagline || '',
      category: category?.name || '', categorySlug: category?.slug || '', launchDate: row.launch_date,
      score: row.vote_score ?? 0, upvotes: row.upvotes_count ?? 0, downvotes: row.downvotes_count ?? 0, viewerVote: 0 as const,
      ratingAverage: row.rating_average === null || row.rating_average === undefined ? null : Number(row.rating_average),
      ratingCount: row.rating_count ?? 0, commentsCount: row.comments_count ?? 0,
      founderName: founder?.name || saas.founder_name || null, founderAvatarUrl: founder?.avatar_url || null
    }
  })
}

export default defineEventHandler(async (event) => {
  requireHunt(event)
  if (!memory || Date.now() - memory.at > MEMORY_TTL_MS) {
    inFlight ??= loadLatest().finally(() => { inFlight = null })
    memory = { at: Date.now(), items: await inFlight }
  }
  // Solo en respuestas correctas: un error nunca debe quedar cacheado.
  setResponseHeaders(event, {
    // Corta a propósito: ocultar o publicar un lanzamiento debe verse en la home en ~1 min, no en horas.
    'Cache-Control': 'public, max-age=30, s-maxage=60, stale-while-revalidate=120',
    'CDN-Cache-Control': 'max-age=60, stale-while-revalidate=120',
    'Vercel-CDN-Cache-Control': 's-maxage=60, stale-while-revalidate=120'
  })
  return { items: memory.items }
})
