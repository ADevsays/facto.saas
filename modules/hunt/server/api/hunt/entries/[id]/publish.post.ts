import { NotifierOrchestrator } from '~/modules/notifier/server/services/notifier.orchestrator'
import { supabase } from '~/server/lib/supabase'
import { getEntryOwner } from '../../../../services/owner.service'
import { requireHunt, requireUuid } from '../../../../utils/http'

export default defineEventHandler(async (event) => {
  requireHunt(event)
  const id = requireUuid(getRouterParam(event, 'id'))
  const { entry, startup } = await getEntryOwner(event, id)
  const categories = Array.isArray(startup.categories) ? startup.categories : startup.categories ? [startup.categories] : []
  if (startup.status !== 'published' || startup.is_incognito || !startup.slug || !startup.name || !categories.length || (entry.tagline?.trim().length || 0) < 10) {
    throw createError({ statusCode: 422, statusMessage: 'Startup does not meet Hunt publication requirements', data: { code: 'startup_not_publishable' } })
  }
  const { data, error } = await supabase.rpc('hunt_publish_entry', { p_entry_id: id })
  if (error || !data) throw createError({ statusCode: error?.message.includes('startup_not_publishable') ? 422 : 409, statusMessage: 'Unable to publish Hunt entry', data: { code: error?.message.includes('startup_not_publishable') ? 'startup_not_publishable' : 'entry_not_found' } })
  // Reactive Telegram announcement (fire-and-forget; idempotent via hunt_launch:<entryId>)
  if ((data as any).status === 'published') {
    new NotifierOrchestrator().notifyHuntLaunchReactive(id).catch(e => console.error('[Hunt] Error notifying Telegram:', e))
  }
  return data
})
