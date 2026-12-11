import { supabase } from '~/server/lib/supabase'
import { getFounderSessionEmail } from '~/modules/add-saas/server/utils/founder-guards'
import { buildSaasHistoryChart, formatRevenue, normalizeSaasHistory, summarizeSaasHistory } from '~/server/utils/saas-history'

// Endpoint publico: solo devuelve la cache de metricas. El refresco contra el proveedor
// lo hace el flujo de publicacion y claim, nunca un GET anonimo.
export default defineEventHandler(async (event) => {
  setResponseHeaders(event, {
    'Cache-Control': 'private, no-store, max-age=0',
    'CDN-Cache-Control': 'no-store',
    'Vercel-CDN-Cache-Control': 'no-store'
  })

  const slug = getRouterParam(event, 'slug')
  if (!slug) throw createError({ statusCode: 400, message: 'Slug is required' })

  const ownerEmail = await getFounderSessionEmail(getCookie(event, 'facto_founder_token') || getHeader(event, 'x-founder-token'))

  const { data: entry, error: entryError } = await supabase
    .from('saas_entries')
    .select('id, name, slug, status, founder_email, is_incognito, mrr, revenue, provider_key_encrypted')
    .eq('slug', slug)
    .in('status', ownerEmail ? ['published', 'pending_review', 'hidden'] : ['published'])
    .maybeSingle()

  if (entryError) {
    console.error('[saas history] Unable to read entry:', entryError.message)
    throw createError({ statusCode: 500, message: 'No fue posible cargar el historial' })
  }
  if (!entry) throw createError({ statusCode: 404, message: 'SaaS not found' })

  const isOwner = Boolean(ownerEmail && entry.founder_email && entry.founder_email.trim().toLowerCase() === ownerEmail)
  if (entry.status !== 'published' && !isOwner) {
    throw createError({ statusCode: 404, message: 'SaaS not found' })
  }

  const isIncognito = entry.is_incognito === true || entry.is_incognito === 'true'
  if (isIncognito && !isOwner) {
    return { history: null, lastSyncedAt: null, mrr: null, revenue: null, formattedRevenue: null, keyStatus: null }
  }

  const fallbackMrr = entry.mrr === null ? null : Number(entry.mrr)
  const persistedRevenue = entry.revenue === null || entry.revenue === undefined ? null : Number(entry.revenue)
  if (!entry.provider_key_encrypted) {
    return {
      history: null,
      lastSyncedAt: null,
      ...summarizeSaasHistory(null, fallbackMrr),
    }
  }

  const { data: cacheRow, error: cacheError } = await supabase
    .from('saas_metrics_cache')
    .select('history_cache, history_synced_at')
    .eq('saas_id', entry.id)
    .maybeSingle()

  if (cacheError) {
    console.error('[saas history] Unable to read metrics cache:', cacheError.message)
  }

  const nowMs = Date.now()
  const cachedAt = cacheRow?.history_synced_at ? new Date(cacheRow.history_synced_at).getTime() : 0
  const history = normalizeSaasHistory(cacheRow?.history_cache)
  const lastSyncedAt = cachedAt || null

  const summary = summarizeSaasHistory(history, fallbackMrr)
  const revenue = summary.revenue ?? (persistedRevenue !== null && persistedRevenue >= 0 ? persistedRevenue : null)
  return {
    history: buildSaasHistoryChart(history, nowMs),
    lastSyncedAt,
    mrr: summary.mrr,
    revenue,
    formattedRevenue: formatRevenue(revenue),
    keyStatus: 'ok',
  }
})
