import { supabase } from '~/server/lib/supabase'
import { requireHunt } from '../../../utils/http'

export default defineEventHandler(async (event) => {
  requireHunt(event)
  const { data, error } = await supabase.from('hunt_comments')
    .select('id,entry_id,parent_id,body,author_name,created_at,moderation_reason,hunt_entries!inner(saas_entries!inner(name,slug))')
    .eq('status', 'pending_review').order('created_at', { ascending: true }).limit(100)
  if (error) throw createError({ statusCode: 503, statusMessage: 'Moderation queue unavailable' })
  return data || []
})
