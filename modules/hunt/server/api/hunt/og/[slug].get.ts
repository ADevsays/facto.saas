import { supabase } from '~/server/lib/supabase'
import { getHuntPublicUrl } from '../../../services/media-storage.service'
import { requireHunt } from '../../../utils/http'
import { normalizeHuntOgProps, type HuntOgPeriod } from '../../../../utils/og-card'

// Datos de la OG de Facto Hunt (`/hunt/og/[slug]`). Devuelve props ya normalizadas
// para la island `HuntLaunch`: sin NaN, sin opcionales nulos. Lee siempre los votos actuales.
function dateBogota(date = new Date()) {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Bogota', year: 'numeric', month: '2-digit', day: '2-digit' }).format(date)
}

function addDaysIso(iso: string, days: number) {
  const d = new Date(`${iso}T12:00:00Z`)
  d.setUTCDate(d.getUTCDate() + days)
  return d.toISOString().slice(0, 10)
}

async function rankPosition(entryId: string, from: string, to: string): Promise<number> {
  const { data, error } = await supabase.from('hunt_entries')
    .select('id,saas_entries!inner(id)')
    .eq('status', 'published').gte('launch_date', from).lte('launch_date', to)
    .eq('saas_entries.status', 'published').eq('saas_entries.is_incognito', false)
    .order('vote_score', { ascending: false }).order('upvotes_count', { ascending: false })
    .order('rating_average', { ascending: false, nullsFirst: false })
    .order('launched_at', { ascending: true }).order('id', { ascending: true })
    .limit(500)
  if (error || !data) return 0
  const index = data.findIndex(row => row.id === entryId)
  return index >= 0 ? index + 1 : 0
}

export default defineEventHandler(async (event) => {
  requireHunt(event)
  const slug = getRouterParam(event, 'slug')
  if (!slug) throw createError({ statusCode: 404, statusMessage: 'Not found', data: { code: 'entry_not_found' } })
  const { data: saas } = await supabase.from('saas_entries').select('id,name,logo_url,website_url,status,is_incognito')
    .eq('slug', slug).eq('status', 'published').maybeSingle()
  if (!saas || saas.is_incognito) throw createError({ statusCode: 404, statusMessage: 'Not found', data: { code: 'entry_not_found' } })
  const { data: entry } = await supabase.from('hunt_entries')
    .select('id,tagline,launch_date,upvotes_count,rating_average,rating_count')
    .eq('saas_id', saas.id).eq('status', 'published').maybeSingle()
  if (!entry) throw createError({ statusCode: 404, statusMessage: 'Not found', data: { code: 'entry_not_found' } })

  const today = dateBogota()
  const launchDate = String(entry.launch_date || '')
  let period: HuntOgPeriod | null = null
  let position = 0
  if (launchDate === today) {
    period = 'day'
    position = await rankPosition(entry.id, today, today)
  } else if (launchDate && launchDate >= addDaysIso(today, -6) && launchDate <= today) {
    period = 'week'
    position = await rankPosition(entry.id, addDaysIso(today, -6), today)
  }

  const { data: media } = await supabase.from('hunt_media').select('webp_key,thumbnail_key,sort_order')
    .eq('entry_id', entry.id).order('sort_order', { ascending: true }).limit(1)
  const key = media?.[0]?.webp_key || media?.[0]?.thumbnail_key
  const screenshotUrl = key ? getHuntPublicUrl(key) : ''

  return normalizeHuntOgProps({
    name: saas.name,
    tagline: entry.tagline,
    logoUrl: saas.logo_url,
    websiteUrl: saas.website_url,
    votes: entry.upvotes_count,
    position,
    period,
    ratingAverage: entry.rating_average,
    ratingCount: entry.rating_count,
    screenshotUrl
  })
})
