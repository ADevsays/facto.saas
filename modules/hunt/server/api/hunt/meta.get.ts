import { supabase } from '~/server/lib/supabase'
import { requireHunt } from '../../utils/http'

// Metadatos ligeros de Hunt (fecha del primer lanzamiento) para numerar las semanas
// sin tener que añadir una consulta más al endpoint pesado /api/hunt/list.
export default defineEventHandler(async (event) => {
  requireHunt(event)
  const first = await supabase.from('hunt_entries').select('launch_date,saas_entries!inner(id)').eq('status', 'published')
    .eq('saas_entries.status', 'published').eq('saas_entries.is_incognito', false)
    .order('launch_date', { ascending: true }).limit(1).maybeSingle()
  if (first.error) throw createError({ statusCode: 503, statusMessage: 'Hunt meta unavailable' })
  setResponseHeaders(event, { 'Cache-Control': 'public, max-age=60, s-maxage=300, stale-while-revalidate=600', 'CDN-Cache-Control': 'public, s-maxage=300, stale-while-revalidate=600' })
  return { firstLaunchDate: (first.data?.launch_date as string | null) ?? null }
})
