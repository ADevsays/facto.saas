import { supabase } from '~/server/lib/supabase'
import { requireHunt, requireUuid } from '../../../../utils/http'
import { getHuntActor } from '../../../../services/actor.service'
import { getHuntAccount } from '../../../../services/account.service'
import { loadCommentsPage } from '../../../../services/comment.service'
import { normalizeCommentPage } from '../../../../../utils/comment-thread'

// Página de 20 comentarios raíz con sus descendientes. `?page=` es 0-based.
export default defineEventHandler(async (event) => {
  requireHunt(event)
  const entryId = requireUuid(getRouterParam(event, 'id'))
  const page = normalizeCommentPage(getQuery(event).page)
  const { data: entry } = await supabase.from('hunt_entries').select('id,saas_entries!inner(founder_id)').eq('id', entryId).eq('status', 'published').maybeSingle()
  if (!entry) throw createError({ statusCode: 404, statusMessage: 'Not found', data: { code: 'entry_not_found' } })
  const saas = Array.isArray(entry.saas_entries) ? entry.saas_entries[0] : entry.saas_entries
  const [actorId, account] = await Promise.all([getHuntActor(event), getHuntAccount(event)])
  return loadCommentsPage(entryId, saas, { actorId, accountId: account?.id ?? null }, page)
})
