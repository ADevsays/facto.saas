import { createHmac, randomBytes } from 'node:crypto'
import type { H3Event } from 'h3'
import { supabase } from '~/server/lib/supabase'

export async function getHuntFounder(event: H3Event) {
  const token = getCookie(event, 'facto_founder_token') || getHeader(event, 'x-founder-token')
  if (!token) return null
  const { data: session } = await supabase.from('founder_sessions').select('founder_email,expires_at').eq('token', token).maybeSingle()
  if (!session?.founder_email || new Date(session.expires_at) <= new Date()) return null
  const email = session.founder_email.trim().toLowerCase()
  const { data: founder } = await supabase.from('founders').select('id,name').eq('email', email).maybeSingle()
  return founder ? { id: founder.id as string, name: founder.name as string | null } : null
}

function digest(value: string, secret: string) {
  return createHmac('sha256', secret).update(value).digest('hex')
}

export async function getHuntActor(event: H3Event, create = false) {
  const config = useRuntimeConfig(event)
  const secret = config.huntIdentitySecret
  if (!secret || String(secret).length < 32) {
    throw createError({ statusCode: 503, statusMessage: 'Hunt identity is not configured', data: { code: 'hunt_unavailable' } })
  }

  let cookie = getCookie(event, 'facto_hunt_actor')
  if (!cookie && !create) return null
  if (!cookie) {
    cookie = randomBytes(32).toString('base64url')
    setCookie(event, 'facto_hunt_actor', cookie, {
      httpOnly: true,
      sameSite: 'lax',
      path: '/',
      maxAge: 60 * 60 * 24 * 365,
      secure: process.env.NODE_ENV === 'production'
    })
  }

  const tokenDigest = digest(cookie, String(secret))
  if (!create) {
    // Public reads may recover an actor that already exists, but must never
    // create rows (including when a client sends a fabricated cookie).
    const { data, error } = await supabase.from('hunt_actors').select('id').eq('token_digest', tokenDigest).maybeSingle()
    if (error) throw createError({ statusCode: 503, statusMessage: 'Hunt identity unavailable' })
    return data?.id ? String(data.id) : null
  }

  const founder = await getHuntFounder(event)
  const { data, error } = await supabase
    .from('hunt_actors')
    .upsert({ token_digest: tokenDigest, last_seen_at: new Date().toISOString(), last_founder_id: founder?.id || null }, { onConflict: 'token_digest' })
    .select('id')
    .single()
  if (error || !data) throw createError({ statusCode: 503, statusMessage: 'Hunt identity unavailable' })
  return data.id as string
}
