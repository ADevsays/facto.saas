import { supabase } from '~/server/lib/supabase'
import { getHuntOwner } from '../../services/owner.service'
import { readHuntBody, requireHunt, requireUuid } from '../../utils/http'

export default defineEventHandler(async (event) => {
  requireHunt(event)
  const body = await readHuntBody<{ saasId?: string }>(event)
  const saasId = requireUuid(body?.saasId)
  const { founderId } = await getHuntOwner(event, saasId)
  const { data, error } = await supabase.from('hunt_entries').upsert({ saas_id: saasId, created_by_founder_id: founderId }, { onConflict: 'saas_id', ignoreDuplicates: true }).select('id,saas_id,status,tagline,launch_date,launched_at').maybeSingle()
  if (error) throw createError({ statusCode: 503, statusMessage: 'Unable to create Hunt draft' })
  if (data) return data
  const existing = await supabase.from('hunt_entries').select('id,saas_id,status,tagline,launch_date,launched_at').eq('saas_id', saasId).single()
  if (existing.error || !existing.data) throw createError({ statusCode: 503, statusMessage: 'Unable to load Hunt entry' })
  return existing.data
})
