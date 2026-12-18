import { supabase } from '~/server/lib/supabase'
import { getEntryOwner } from '../../../services/owner.service'
import { filterHuntLongDescription } from '../../../services/comment-filter.service'
import { readHuntBody, requireHunt, requireUuid } from '../../../utils/http'
import { isMissingColumn } from '../../../utils/schema-compat'
import { huntTaglineHasLink } from '~/modules/hunt/utils/tagline'

export default defineEventHandler(async (event) => {
  requireHunt(event)
  const id = requireUuid(getRouterParam(event, 'id'))
  const { entry } = await getEntryOwner(event, id)
  const body = await readHuntBody<{ tagline?: unknown; longDescription?: unknown; action?: string }>(event)
  if (body.action === 'hide') {
    if (entry.status !== 'published') throw createError({ statusCode: 409, statusMessage: 'Only published entries can be hidden' })
    const { data, error } = await supabase.from('hunt_entries').update({ status: 'hidden', updated_at: new Date().toISOString() }).eq('id', id).select('id,status,tagline').single()
    if (error || !data) throw createError({ statusCode: 503, statusMessage: 'Unable to hide Hunt entry' })
    return data
  }
  const updates: Record<string, unknown> = {}
  if ('longDescription' in body) {
    // La descripción detallada se puede editar también con la entrada publicada.
    const description = filterHuntLongDescription(body.longDescription)
    if (!description.ok) throw createError({ statusCode: 422, statusMessage: 'Invalid long description', data: { code: 'long_description_rejected', reason: description.reason } })
    updates.long_description = description.value
  }
  if ('tagline' in body || !('longDescription' in body)) {
    const tagline = typeof body?.tagline === 'string' ? body.tagline.normalize('NFKC').replace(/\s+/g, ' ').trim() : ''
    if (tagline.length > 140) throw createError({ statusCode: 422, statusMessage: 'Tagline must be 140 characters or fewer' })
    // La frase se muestra en Hunt y en Telegram, donde un dominio queda como enlace activo.
    if (huntTaglineHasLink(tagline)) throw createError({ statusCode: 422, statusMessage: 'Tagline cannot contain links', data: { code: 'tagline_has_link' } })
    // Una frase igual a la guardada no cuenta como edición: permite guardar texto y descripción juntos.
    if (entry.status === 'published' && tagline !== (entry.tagline || '')) throw createError({ statusCode: 409, statusMessage: 'Published entries cannot be edited here' })
    if (entry.status !== 'published') updates.tagline = tagline || null
  }
  // Solo se pide long_description si se está escribiendo: guardar la frase funciona aunque la migración falte.
  const { data, error } = await supabase.from('hunt_entries').update({ ...updates, updated_at: new Date().toISOString() }).eq('id', id).select('long_description' in updates ? 'id,status,tagline,long_description' : 'id,status,tagline').single()
  if (isMissingColumn(error)) throw createError({ statusCode: 503, statusMessage: 'Hunt migration pending', data: { code: 'hunt_migration_pending' } })
  if (error || !data) throw createError({ statusCode: 503, statusMessage: 'Unable to save Hunt entry' })
  return data
})
