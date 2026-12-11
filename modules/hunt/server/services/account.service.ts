import { randomBytes } from 'node:crypto'
import type { H3Event } from 'h3'
import { supabase } from '~/server/lib/supabase'
import { isStartupFounder, publicAuthorName } from '../../utils/account'

export interface HuntAccount {
  id: string
  displayName: string
  founderId: string | null
  founderName: string | null
  /** Solo para comparaciones en servidor: nunca se devuelve al cliente ni se registra. */
  email: string
}


function sessionToken(event: H3Event) {
  return getCookie(event, 'facto_founder_token') || getHeader(event, 'x-founder-token') || null
}

/** Correo verificado por OTP de la sesión actual (founder_sessions), o null si no hay sesión vigente. */
export async function readSessionEmail(event: H3Event): Promise<string | null> {
  const token = sessionToken(event)
  if (!token) return null
  const { data: session } = await supabase.from('founder_sessions').select('founder_email,expires_at').eq('token', token).maybeSingle()
  const email = session?.founder_email?.trim().toLowerCase()
  if (!email || new Date(session!.expires_at) <= new Date()) return null
  return email
}

/**
 * Cuenta de Hunt asociada a la sesión OTP. Con `create` la crea la primera vez (calificar y comentar requieren cuenta).
 * Si el correo pertenece a un founder, la cuenta queda vinculada a su perfil.
 */
export async function getHuntAccount(event: H3Event, create = false): Promise<HuntAccount | null> {
  const email = await readSessionEmail(event)
  if (!email) return null
  const [{ data: founder }, existing] = await Promise.all([
    supabase.from('founders').select('id,name').eq('email', email).maybeSingle(),
    supabase.from('hunt_accounts').select('id,display_name,founder_id').eq('email', email).maybeSingle()
  ])
  if (existing.error) throw createError({ statusCode: 503, statusMessage: 'Hunt identity unavailable', data: { code: 'hunt_unavailable' } })
  let row = existing.data
  if (!row) {
    if (!create) return null
    const inserted = await supabase.from('hunt_accounts')
      .upsert({ email, display_name: `user-${randomBytes(3).toString('hex')}`, founder_id: founder?.id || null }, { onConflict: 'email', ignoreDuplicates: true })
      .select('id,display_name,founder_id').maybeSingle()
    if (inserted.error) throw createError({ statusCode: 503, statusMessage: 'Hunt identity unavailable', data: { code: 'hunt_unavailable' } })
    row = inserted.data || (await supabase.from('hunt_accounts').select('id,display_name,founder_id').eq('email', email).single()).data
  }
  if (!row) throw createError({ statusCode: 503, statusMessage: 'Hunt identity unavailable', data: { code: 'hunt_unavailable' } })
  if (create && (founder?.id || null) !== row.founder_id) {
    await supabase.from('hunt_accounts').update({ founder_id: founder?.id || null, last_seen_at: new Date().toISOString() }).eq('id', row.id)
    row = { ...row, founder_id: founder?.id || null }
  }
  return { id: row.id as string, displayName: row.display_name as string, founderId: row.founder_id as string | null, founderName: (founder?.name as string | null) ?? null, email }
}

export async function requireHuntAccount(event: H3Event): Promise<HuntAccount> {
  const account = await getHuntAccount(event, true)
  if (!account) throw createError({ statusCode: 401, statusMessage: 'Account required', data: { code: 'account_required' } })
  return account
}

export { isStartupFounder, publicAuthorName }
