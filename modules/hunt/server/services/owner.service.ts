import type { H3Event } from 'h3'
import { supabase } from '~/server/lib/supabase'

export async function getHuntOwner(event: H3Event, saasId: string) {
  const token = getCookie(event, 'facto_founder_token') || getHeader(event, 'x-founder-token')
  if (!token) throw createError({ statusCode: 401, statusMessage: 'Founder session required', data: { code: 'owner_session_required' } })
  const { data: session } = await supabase.from('founder_sessions').select('founder_email,expires_at').eq('token', token).maybeSingle()
  if (!session) throw createError({ statusCode: 401, statusMessage: 'Founder session required', data: { code: 'owner_session_required' } })
  const email = session.founder_email?.trim().toLowerCase()
  if (!email || new Date(session.expires_at) <= new Date()) throw createError({ statusCode: 401, statusMessage: 'Founder session required', data: { code: 'owner_session_required' } })
  const { data: startup } = await supabase.from('saas_entries').select('id,founder_id,founder_email,status,is_incognito,name,slug,categories!saas_categories(id,slug)').eq('id', saasId).maybeSingle()
  if (!startup) throw createError({ statusCode: 404, statusMessage: 'Not found', data: { code: 'entry_not_found' } })
  let founderId: string | null = null
  const { data: founder } = await supabase.from('founders').select('id').eq('email', email).maybeSingle()
  founderId = founder?.id || null
  const isOwner = startup.founder_email?.trim().toLowerCase() === email || (!!founderId && startup.founder_id === founderId)
  if (!isOwner) throw createError({ statusCode: 404, statusMessage: 'Not found', data: { code: 'entry_not_found' } })
  return { email, founderId, startup }
}

/** true si la sesión de fundador actual es dueña de la startup de esta entrada de Hunt (sin lanzar error). */
export async function isHuntEntryFounder(event: H3Event, entryId: string): Promise<boolean> {
  const token = getCookie(event, 'facto_founder_token') || getHeader(event, 'x-founder-token')
  if (!token) return false
  const { data: entry } = await supabase.from('hunt_entries').select('saas_id').eq('id', entryId).maybeSingle()
  if (!entry) return false
  try {
    await getHuntOwner(event, String(entry.saas_id))
    return true
  } catch (error: any) {
    // 401 (sin sesión válida) y 404 (no es su startup) significan "no es dueño"; el resto sí se propaga.
    if (error?.statusCode === 401 || error?.statusCode === 404) return false
    throw error
  }
}

export async function getEntryOwner(event: H3Event, entryId: string) {
  const { data: entry } = await supabase.from('hunt_entries').select('id,saas_id,status,tagline,saas_entries!inner(id)').eq('id', entryId).maybeSingle()
  if (!entry) throw createError({ statusCode: 404, statusMessage: 'Not found', data: { code: 'entry_not_found' } })
  const { startup, email, founderId } = await getHuntOwner(event, entry.saas_id)
  return { entry, startup, email, founderId }
}
