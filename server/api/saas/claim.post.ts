import { triggerRankingMoveCheck } from '~/modules/notifier/server/services/ranking-move-notifier.service'
import { supabase } from '~/server/lib/supabase'
import { processProviderInfo } from '~/modules/add-saas/server/services/saas.service'
import { isKnownProvider } from '~/modules/add-saas/server/services/provider.factory'
import {
  getFounderSessionEmail,
  parseBoundedText,
  parseHttpsUrl,
  parseProfileName
} from '~/modules/add-saas/server/utils/founder-guards'

const FOUNDER_COLUMNS = 'id, email, name, twitter_url, linkedin_url, instagram_url, country_slug, created_at'

export default defineEventHandler(async (event) => {
  // Reclamar exige sesion de fundador (OTP previo). El email de la sesion es la unica fuente de verdad.
  const sessionEmail = await getFounderSessionEmail(getCookie(event, 'facto_founder_token') || getHeader(event, 'x-founder-token'))
  if (!sessionEmail) {
    throw createError({ statusCode: 401, message: 'Inicia sesión como fundador para reclamar esta startup.' })
  }

  const body = await readBody<{
    saasId: string
    email?: string
    name?: string
    countrySlug?: string
    twitterUrl?: string
    linkedinUrl?: string
    instagramUrl?: string
    intent: 'founder' | 'mrr'
    providerSlug?: string
    providerKey?: string
  }>(event)

  if (!body || typeof body.saasId !== 'string' || !body.saasId || !body.intent) {
    throw createError({ statusCode: 400, message: 'saasId and intent are required' })
  }

  if (body.intent !== 'founder' && body.intent !== 'mrr') {
    throw createError({ statusCode: 400, message: 'Intent no válido' })
  }

  if (body.intent === 'mrr') {
    const key = typeof body.providerKey === 'string' ? body.providerKey.trim() : ''
    if (!isKnownProvider(body.providerSlug) || !key || key.length > 4096) {
      throw createError({ statusCode: 400, message: 'provider and key are required for MRR verification' })
    }
    body.providerKey = key
  }

  const { data: entry, error: entryError } = await supabase
    .from('saas_entries')
    .select('id, founder_email, slug, status, mrr, saas_categories(categories(slug)), saas_countries(countries(slug))')
    .eq('id', body.saasId)
    .single()

  if (entryError || !entry) {
    throw createError({ statusCode: 404, message: 'Startup not found' })
  }

  if (!entry.founder_email || entry.founder_email.trim().toLowerCase() !== sessionEmail) {
    throw createError({ statusCode: 403, message: 'La sesión no corresponde al fundador registrado de esta startup' })
  }

  if (body.intent === 'mrr') {
    const fakeBody = {
      providerSlug: body.providerSlug,
      providerKey: body.providerKey
    } as any

    const pData = await processProviderInfo(fakeBody, event)

    if (!pData.hasProvider || !pData.providerId) {
      throw createError({ statusCode: 400, message: 'Invalid provider details or MRR could not be verified' })
    }

    // No cambia el estado de publicacion: la revision humana sigue mandando.
    const { error: updateError } = await supabase
      .from('saas_entries')
      .update({
        provider_id: pData.providerId,
        provider_key_encrypted: pData.providerKeyEncrypted,
        ...(pData.mrr !== null && { mrr: pData.mrr, revenue: 0 }),
        ...(pData.currency && { currency: pData.currency }),
      })
      .eq('id', body.saasId)

    if (updateError) {
      throw createError({ statusCode: 500, message: 'Failed to update MRR info' })
    }

    if (pData.mrr !== null) {
      triggerRankingMoveCheck({ startupId: body.saasId, oldMrr: (entry as any).mrr ?? null, newMrr: pData.mrr })
    }

    // Async Background Sync
    ;(async () => {
      try {
        const { getProvider } = await import('~/modules/add-saas/server/services/provider.factory')
        const service = getProvider(body.providerSlug as any)
        // El marcador OAuth de MercadoPago no es una credencial real: no hay historial que consultar
        const isMpOauthMarker = body.providerSlug === 'mercadopago' && body.providerKey === 'MERCADO_PAGO_OAUTH_TOKEN'
        if (service.getHistory && !isMpOauthMarker) {
          const history = await service.getHistory(body.providerKey!)
          if (history) {
            let realAllTimeRevenue = 0
            let mrrVal = pData.mrr ?? 0

            if (history.charges?.length) {
              realAllTimeRevenue = history.charges.reduce((sum: number, c: any) => sum + c.amount, 0)
            }
            if (history.subscriptions?.length) {
              const nowSec = Math.floor(Date.now() / 1000)
              let currentMrr = 0
              for (const s of history.subscriptions) {
                if (s.created <= nowSec && (s.canceledAt === null || s.canceledAt > nowSec)) {
                  currentMrr += s.mrr
                }
              }
              mrrVal = Math.round(currentMrr)
            }

            let allTimeRev = '$0'
            if (realAllTimeRevenue > 0) {
              if (realAllTimeRevenue >= 1000000) allTimeRev = `$${(realAllTimeRevenue / 1000000).toFixed(1)}M`.replace('.0', '')
              else if (realAllTimeRevenue >= 1000) allTimeRev = `$${(realAllTimeRevenue / 1000).toFixed(1).replace('.0', '')}K`
              else allTimeRev = `$${Math.round(realAllTimeRevenue)}`
            } else if (mrrVal > 0) {
              const annual = mrrVal * 12
              if (annual >= 1000000) allTimeRev = `$${(annual / 1000000).toFixed(1)}M`.replace('.0', '')
              else if (annual >= 1000) allTimeRev = `$${(annual / 1000).toFixed(1).replace('.0', '')}K`
              else allTimeRev = `$${annual}`
            }

            const storage = useStorage('cache')
            const cacheKey = `history:${body.providerSlug}:${body.saasId}`
            await storage.setItem(cacheKey, { history, timestamp: Date.now() })
            await storage.setItem(`metrics:${body.saasId}`, { mrr: mrrVal, revenue: allTimeRev })

            await Promise.all([
              supabase.from('saas_metrics_cache').upsert({
                saas_id: body.saasId,
                history_cache: history,
                history_synced_at: new Date().toISOString()
              }),
              supabase.from('saas_entries').update({
                mrr: mrrVal,
                revenue: Math.round(realAllTimeRevenue)
              }).eq('id', body.saasId)
            ])
            triggerRankingMoveCheck({ startupId: body.saasId, oldMrr: pData.mrr ?? (entry as any).mrr ?? null, newMrr: mrrVal })
          }
        }
      } catch (e) {
        console.error('[Claim MRR Sync Error]:', e)
      }
    })()

    return { success: true, mrr: pData.mrr }
  }

  // Intent founder: el perfil existente no se sobrescribe; solo se crea si no existe y se vincula.
  const name = parseProfileName(body.name)
  if (!name) {
    throw createError({ statusCode: 400, message: 'El nombre debe tener entre 1 y 80 caracteres y no puede incluir comas ni paréntesis.' })
  }

  const socials: Record<string, string | null> = {}
  for (const [field, column] of [['twitterUrl', 'twitter_url'], ['linkedinUrl', 'linkedin_url'], ['instagramUrl', 'instagram_url']] as const) {
    const raw = body[field]
    if (!raw) continue
    const url = parseHttpsUrl(raw)
    if (!url) throw createError({ statusCode: 400, message: `La URL de ${field} debe ser https y válida.` })
    socials[column] = url
  }

  let countrySlug: string | null = null
  if (body.countrySlug) {
    const parsed = parseBoundedText(body.countrySlug, 60)
    if (parsed === null || !/^[a-z0-9-]+$/.test(parsed)) {
      throw createError({ statusCode: 400, message: 'El país no es válido.' })
    }
    countrySlug = parsed
  }

  const { data: existing, error: lookupError } = await supabase
    .from('founders')
    .select(FOUNDER_COLUMNS)
    .eq('email', sessionEmail)
    .maybeSingle()

  if (lookupError) {
    throw createError({ statusCode: 500, message: 'Failed to create or update founder profile' })
  }

  let founder = existing
  if (!founder) {
    const { data: created, error: insertError } = await supabase
      .from('founders')
      .insert({ email: sessionEmail, name, country_slug: countrySlug, ...socials })
      .select(FOUNDER_COLUMNS)
      .single()

    if (insertError || !created) {
      throw createError({ statusCode: 500, message: 'Failed to create or update founder profile' })
    }
    founder = created
  }

  const { error: updateError } = await supabase
    .from('saas_entries')
    .update({ founder_id: founder.id, founder_name: founder.name || name })
    .eq('id', body.saasId)

  if (updateError) {
    throw createError({ statusCode: 500, message: 'Failed to link founder to startup' })
  }

  if (countrySlug) {
    const { data: country } = await supabase
      .from('countries')
      .select('id')
      .eq('slug', countrySlug)
      .single()

    if (country) {
      await supabase
        .from('saas_countries')
        .delete()
        .eq('saas_id', body.saasId)

      await supabase
        .from('saas_countries')
        .insert({ saas_id: body.saasId, country_id: country.id })
    }
  }

  return { founder }
})
