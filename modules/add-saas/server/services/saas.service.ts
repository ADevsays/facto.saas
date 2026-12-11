import { supabase } from '~/server/lib/supabase'
import type { SaasSubmission, SaasPublicProfile } from '~/modules/add-saas/types'
import { getProvider } from './provider.factory'
import { slugify } from '~/utils/slugify'
import { fetchWebsiteMetaDescription } from '../utils/scraper'
import { verifyMpVerifiedMrr } from '../utils/mp-mrr-token'

// Slugs que chocan con rutas de la app: se les añade un sufijo.
const RESERVED_STARTUP_SLUGS = new Set(['admin', 'api', 'hunt', 'stats', 'dashboard', 'ranking', 'saas', 'herramientas', 'founder', 'feedback', 'info', 'metodologia', 'privacidad', 'terminos'])

export function toStartupSlug(name: string): string {
  const base = slugify(name)
  return RESERVED_STARTUP_SLUGS.has(base) ? `${base}-app` : base
}

export interface ProviderData {
  providerId: string | null
  providerKeyEncrypted: string | null
  mrr: number | null
  currency: string
  hasProvider: boolean
  clearProvider: boolean
}

/** Marca el token de MRR verificado como usado (bucket de un solo uso, ventana = vida del token). */
async function consumeMpTokenOnce(token: string): Promise<boolean> {
  const signature = token.split(':')[2] || ''
  if (!signature) return false
  const { data, error } = await supabase.rpc('consume_hunt_rate_limit', {
    p_bucket_key: `mp_mrr:${signature}`,
    p_action: 'mp_mrr_once',
    p_limit: 1,
    p_window_seconds: 15 * 60
  })
  if (error) {
    console.error('[Publish] MP token single-use check unavailable:', error.message)
    return false
  }
  return data === true
}

export async function processProviderInfo(body: SaasSubmission, event: any): Promise<ProviderData> {
  const hasProvider = !!(body.providerSlug && body.providerKey)
  if (!hasProvider) {
    return { providerId: null, providerKeyEncrypted: null, mrr: null, currency: 'USD', hasProvider: false, clearProvider: false }
  }

  const { data: providerRow } = await supabase
    .from('payment_providers')
    .select('id')
    .eq('slug', body.providerSlug!)
    .single()

  if (!providerRow) {
    return { providerId: null, providerKeyEncrypted: null, mrr: null, currency: 'USD', hasProvider: false, clearProvider: true }
  }

  let mrr: number | null = null
  let currency = 'USD'

  let valid = false
  try {
    if (body.providerSlug === 'mercadopago' && body.providerKey === 'MERCADO_PAGO_OAUTH_TOKEN') {
      // Solo se acepta el MRR firmado por el callback OAuth. Se consume al usarlo.
      // Además de la firma HMAC y la caducidad de 10 min, el token es de un solo uso en el servidor:
      // una conexión OAuth verifica una sola startup aunque alguien copie la cookie y la reenvíe.
      const mpCookie = getCookie(event, 'mp_verified_mrr')
      const verifiedMrr = verifyMpVerifiedMrr(mpCookie)
      if (verifiedMrr !== null && await consumeMpTokenOnce(mpCookie!)) {
        mrr = verifiedMrr
        valid = true
        deleteCookie(event, 'mp_verified_mrr', { path: '/' })
      }
    } else {
      const service = getProvider(body.providerSlug!)
      const result = await service.getMrr(body.providerKey!)
      if (result.valid) {
        valid = true
        mrr = result.mrr
        currency = result.currency
      }
    }
  } catch (e) {
    console.error('[Publish] Failed to verify MRR:', e)
  }

  // A provider association means its credential was verified. Rejected keys
  // are never encrypted or stored as a connection; publication then follows
  // the normal no-provider review path.
  if (!valid) {
    return { providerId: null, providerKeyEncrypted: null, mrr: null, currency: 'USD', hasProvider: false, clearProvider: true }
  }

  return {
    providerId: providerRow.id,
    providerKeyEncrypted: encryptProviderKey(body.providerKey!),
    mrr,
    currency,
    hasProvider: true,
    clearProvider: false
  }
}

export async function upsertSaasEntry(
  body: SaasSubmission, 
  websiteUrl: string | null,
  pData: ProviderData, 
  matchedCategories: { id: string, name: string, slug: string }[],
  matchedCountry: { id: number, name: string, slug: string, flag: string } | null
): Promise<SaasPublicProfile & { status: string, created: boolean, duplicate: boolean }> {
  const isIncognito = !!body.isIncognito
  const slugVal = isIncognito ? null : toStartupSlug(body.name.trim())
  
  const getMappedValue = <T>(val: T | undefined | null) => (isIncognito ? null : (val ?? null))
  
  const logoUrl = getMappedValue(body.logoUrl)

  let startupType = getMappedValue(body.startupType)
  if (!isIncognito && websiteUrl && !startupType && !body.id) {
    startupType = await fetchWebsiteMetaDescription(websiteUrl)
  }

  const payload: Record<string, any> = {
    name: getMappedValue(body.name.trim()),
    slug: slugVal,
    logo_url: logoUrl,
    website_url: getMappedValue(websiteUrl),
    founder_name: getMappedValue(body.founderName),
    founder_email: body.founderEmail?.trim().toLowerCase() || null,
    startup_type: startupType,
    is_incognito: isIncognito,
    ...(pData.clearProvider
      ? { mrr: null, revenue: null, provider_id: null, provider_key_encrypted: null }
      : pData.mrr !== null && { mrr: pData.mrr, revenue: body.providerSlug === 'revenuecat' ? null : 0 }),
    ...(pData.currency && { currency: pData.currency }),
    ...(!pData.clearProvider && pData.providerId && { provider_id: pData.providerId }),
    ...(!pData.clearProvider && pData.providerKeyEncrypted && { provider_key_encrypted: pData.providerKeyEncrypted })
  }

  // An edit must never overwrite stored data with a value the request did not
  // send. Absent fields (undefined) are left out of the payload so the existing
  // column is preserved; an explicit null still clears the field on purpose.
  if (body.id && !isIncognito) {
    const omittedFields: Array<[string, unknown]> = [
      ['logo_url', body.logoUrl],
      ['website_url', body.websiteUrl],
      ['founder_name', body.founderName],
      ['founder_email', body.founderEmail],
      ['startup_type', body.startupType],
    ]
    for (const [column, value] of omittedFields) {
      if (value === undefined) delete payload[column]
    }
  }
  if (body.id && body.isIncognito === undefined) delete payload.is_incognito

  let entryId = body.id
  let existingEntry: any = null

  if (entryId) {
    const { data: existing } = await supabase.from('saas_entries').select('*').eq('id', entryId).maybeSingle()
    existingEntry = existing
  } else if (!isIncognito) {
    // 1. Check by slug
    if (slugVal) {
      const { data: bySlug } = await supabase
        .from('saas_entries')
        .select('*')
        .eq('slug', slugVal)
        .order('published_at', { ascending: false })
        .limit(1)
        .maybeSingle()
      if (bySlug) existingEntry = bySlug
    }

    // 2. Check by the canonical URL if not found by slug. Do not interpolate
    // user input into PostgREST's filter grammar.
    if (!existingEntry && websiteUrl) {
      const { data: byUrl } = await supabase
        .from('saas_entries')
        .select('*')
        .eq('website_url', websiteUrl)
        .order('published_at', { ascending: false })
        .limit(1)
        .maybeSingle()
      if (byUrl) existingEntry = byUrl
    }

    // 3. Check by founder_email and name
    if (!existingEntry && body.founderEmail && body.name) {
      const { data: byEmailName } = await supabase
        .from('saas_entries')
        .select('*')
        .eq('founder_email', body.founderEmail.trim().toLowerCase())
        .ilike('name', body.name.trim())
        .order('published_at', { ascending: false })
        .limit(1)
        .maybeSingle()
      if (byEmailName) existingEntry = byEmailName
    }

  }

  // A registration request is public. When it resolves to an existing row but
  // does not explicitly target that row, it is a replay, not an edit. Never let
  // a retry overwrite a reviewed startup or retrigger registration side effects.
  const isDuplicateRegistration = !body.id && !!existingEntry

  if (body.id && !existingEntry) {
    throw createError({ statusCode: 404, message: 'Startup not found' })
  }

  let entry: any
  let error: any
  // A valid provider key publishes immediately. Without a key, a new
  // submission enters manual review. Explicit edits to an already published
  // entry preserve its public status even when the founder does not resubmit a key.
  let status = pData.hasProvider ? 'published' : 'pending_review'
  if (existingEntry?.status === 'published' && !pData.hasProvider) {
    status = 'published'
  }

  // Never drop an existing provider connection because a re-verification failed
  // (invalid key or a transient provider error): keep it and report the failure.
  if (pData.clearProvider && existingEntry && body.id) {
    throw createError({ statusCode: 422, message: 'No fue posible verificar la clave del proveedor. Se conservó la conexión actual.' })
  }

  if (isDuplicateRegistration) {
    throw createError({ statusCode: 409, message: 'A startup with these details already exists. Sign in with the founder email to manage it.' })
  } else if (entryId && existingEntry) {
    const shouldSetPublishedAt = status === 'published' && existingEntry.status !== 'published'
    
    const res = await supabase.rpc('save_saas_entry_with_relations', {
      p_entry_id: entryId,
      p_payload: {
        ...payload,
        status,
        ...(shouldSetPublishedAt ? { published_at: new Date().toISOString() } : {})
      },
      p_category_ids: matchedCategories.map(category => category.id),
      p_country_id: matchedCountry?.id || null
    }).single()
    entry = res.data
    error = res.error
  } else {
    const res = await supabase.rpc('save_saas_entry_with_relations', {
      p_entry_id: null,
      p_payload: {
      ...payload,
      status,
      views: 0,
      ...(status === 'published' ? { published_at: new Date().toISOString() } : {})
      },
      p_category_ids: matchedCategories.map(category => category.id),
      p_country_id: matchedCountry?.id || null
    }).single()
    entry = res.data
    error = res.error
  }

  if (error?.code === '23505') {
    throw createError({ statusCode: 409, message: 'A startup with these details already exists. Sign in with the founder email to manage it.' })
  }
  if (error || !entry) throw createError({ statusCode: 500, message: error?.message || 'Failed to save entry' })

  const { data: finalEntry } = await supabase
    .from('saas_entries')
    .select(`id, name, slug, logo_url, website_url, founder_name, startup_type, is_incognito, mrr, currency, published_at,
      categories!saas_categories ( name, slug ),
      countries!saas_countries ( name, slug, flag ),
      payment_providers ( slug )`)
    .eq('id', entry.id)
    .single()

  if (!finalEntry) throw createError({ statusCode: 500, message: 'Failed to fetch entry after creation' })

  return {
    id: finalEntry.id,
    name: finalEntry.name,
    slug: finalEntry.slug,
    logoUrl: finalEntry.logo_url,
    websiteUrl: finalEntry.website_url,
    founderName: finalEntry.founder_name,
    startupType: (finalEntry as any).startup_type,
    category: (finalEntry.categories as any[])[0]?.name ?? '',
    categories: (finalEntry.categories as any[]) || [],
    country: (finalEntry.countries as any[])?.[0] || null,
    provider: (finalEntry.payment_providers as any)?.slug ?? null,
    isIncognito: finalEntry.is_incognito,
    mrr: finalEntry.mrr,
    currency: finalEntry.currency,
    publishedAt: finalEntry.published_at,
    status,
    created: !existingEntry,
    duplicate: isDuplicateRegistration
  } as SaasPublicProfile & { status: string, created: boolean, duplicate: boolean }
}
