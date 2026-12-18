import { randomUUID } from 'node:crypto'
import { triggerRankingMoveCheck } from '~/modules/notifier/server/services/ranking-move-notifier.service'
import { supabase } from '~/server/lib/supabase'
import type { SaasSubmission } from '~/modules/add-saas/types'
import { processProviderInfo, toStartupSlug, upsertSaasEntry } from '../services/saas.service'
import { guardSubmission, normalizeFounderEmail } from '../services/submission-guard'
import { sendFoundersReport } from '~/modules/leadmagnets/server/services/email'
import { sendFounderWelcomeEmail, escapeHtml, clampText } from '../services/founderEmail'
import { getFounderSessionEmail } from '../utils/founder-guards'
import { NotifierOrchestrator } from '~/modules/notifier/server/services/notifier.orchestrator'
import { uploadOptimizedLogo } from '~/server/utils/logo-storage'
import { findMissingCategorySlugs, normalizeCategorySlugs, normalizeWebsiteUrl } from '../../utils/submission'
import { readHuntBody, requireHunt } from '~/modules/hunt/server/utils/http'
import { filterHuntLongDescription } from '~/modules/hunt/server/services/comment-filter.service'
import { huntTaglineProblem, normalizeHuntTagline } from '~/modules/hunt/utils/tagline'

// Ventana de correos de bienvenida: maximo 5 por hora y por IP+email (memoria del proceso).
const WELCOME_WINDOW_MS = 60 * 60 * 1000
const WELCOME_MAX_PER_WINDOW = 5
const welcomeHits = new Map<string, number[]>()

function allowWelcomeEmail(key: string, now = Date.now()): boolean {
  if (welcomeHits.size > 5000) welcomeHits.clear()
  const recent = (welcomeHits.get(key) ?? []).filter(time => now - time < WELCOME_WINDOW_MS)
  if (recent.length >= WELCOME_MAX_PER_WINDOW) {
    welcomeHits.set(key, recent)
    return false
  }
  recent.push(now)
  welcomeHits.set(key, recent)
  return true
}

async function assertFounderCanUpdate(event: any, saasId: string) {
  const token = getCookie(event, 'facto_founder_token') || getHeader(event, 'x-founder-token')
  if (!token) throw createError({ statusCode: 401, message: 'Founder session required to update a startup' })

  const sessionEmail = await getFounderSessionEmail(token)
  if (!sessionEmail) {
    throw createError({ statusCode: 401, message: 'Session expired or invalid' })
  }

  const { data: startup, error: startupError } = await supabase
    .from('saas_entries')
    .select('founder_email')
    .eq('id', saasId)
    .single()

  if (startupError || !startup) throw createError({ statusCode: 404, message: 'Startup not found' })
  if (!startup.founder_email || startup.founder_email.trim().toLowerCase() !== sessionEmail) {
    throw createError({ statusCode: 403, message: 'You do not have permission to update this startup' })
  }
}

// Respuesta de alta pendiente falsa para altas descartadas: la forma es la de upsertSaasEntry, sin tocar la BD.
function shadowStartupProfile(
  body: SaasSubmission,
  websiteUrl: string | null,
  matchedCategories: { id: string, name: string, slug: string }[],
  matchedCountry: { id: number, name: string, slug: string, flag: string } | null
) {
  const name = body.name.trim()
  return {
    id: randomUUID(),
    name,
    slug: body.isIncognito ? null : toStartupSlug(name),
    logoUrl: null,
    websiteUrl,
    founderName: body.founderName || null,
    startupType: (body as any).startupType ?? null,
    category: matchedCategories[0]?.name ?? '',
    categories: matchedCategories,
    country: matchedCountry,
    provider: body.providerSlug ?? null,
    isIncognito: !!body.isIncognito,
    mrr: null,
    currency: 'USD',
    publishedAt: null,
    status: 'pending_review',
    created: true,
    duplicate: false,
    ...(body.source === 'hunt' && { hunt: { id: randomUUID(), status: 'pending_review', tagline: body.hunt?.tagline ?? null } })
  }
}

export default defineEventHandler(async (event) => {
  const body = await readHuntBody<SaasSubmission>(event, 12 * 1024 * 1024)
  if (event.context.huntSubmitOnly) body.source = 'hunt'
  if (body.source === 'hunt') {
    requireHunt(event)
    if (body.id) throw createError({ statusCode: 409, statusMessage: 'Existing startups must enable Hunt from the dashboard', data: { code: 'existing_entry_use_dashboard' } })
    const tagline = normalizeHuntTagline(body.hunt?.tagline)
    if (!tagline) throw createError({ statusCode: 422, statusMessage: 'Invalid Hunt tagline', data: { code: 'startup_not_publishable', reason: huntTaglineProblem(body.hunt?.tagline) } })
    const description = filterHuntLongDescription(body.hunt?.longDescription)
    if (!description.ok) throw createError({ statusCode: 422, statusMessage: 'Invalid Hunt long description', data: { code: 'long_description_rejected', reason: description.reason } })
    body.hunt = { tagline, longDescription: description.value }
  }

  // Formulario normal con "Poner en Hunt": la frase se valida antes de crear nada, para no dejar un alta a medias.
  const normalHuntTagline = body.source !== 'hunt' && body.putInHunt === true && !body.id
    ? normalizeHuntTagline(body.hunt?.tagline)
    : null
  if (body.source !== 'hunt' && body.putInHunt === true && !body.id && !normalHuntTagline) {
    throw createError({ statusCode: 422, statusMessage: 'Invalid Hunt tagline', data: { code: 'invalid_hunt_tagline', reason: huntTaglineProblem(body.hunt?.tagline) } })
  }

  // Altas nuevas (formulario normal y /hunt): correo obligatorio, con una sola @ y dominio canónico.
  // Se valida antes de cualquier consulta para que un envío basura no cueste lecturas de BD.
  let founderEmailDomain = ''
  if (!body.id) {
    const founder = normalizeFounderEmail(body.founderEmail)
    if (!founder) throw createError({ statusCode: 422, statusMessage: 'A valid founder email is required', data: { code: 'invalid_founder_email' } })
    body.founderEmail = founder.email
    founderEmailDomain = founder.domain
  }

  // 1. Guard clauses for essential fields
  if (!body.name?.trim()) throw createError({ statusCode: 400, message: 'name is required' })
  if (body.name.trim().length > 120) throw createError({ statusCode: 422, message: 'name must have at most 120 characters' })
  let requestedCategorySlugs: string[]
  try {
    requestedCategorySlugs = normalizeCategorySlugs(body.categorySlugs)
  } catch (error: any) {
    throw createError({ statusCode: 422, message: error.message })
  }
  body.categorySlugs = requestedCategorySlugs
  if (body.id) await assertFounderCanUpdate(event, body.id)

  // 2. Format URL
  let websiteUrl: string | null
  try {
    websiteUrl = normalizeWebsiteUrl(body.websiteUrl)
  } catch {
    throw createError({ statusCode: 422, message: 'websiteUrl must be a valid HTTP(S) URL' })
  }

  // 3. Validate Categories and Country
  const { data: matchedCategories } = await supabase
    .from('categories')
    .select('id, name, slug')
    .in('slug', requestedCategorySlugs)

  if (!matchedCategories || matchedCategories.length !== requestedCategorySlugs.length) {
    const missingSlugs = findMissingCategorySlugs(requestedCategorySlugs, matchedCategories || [])
    throw createError({ statusCode: 422, message: `Categories not found: ${missingSlugs.join(', ')}` })
  }

  let matchedCountry = null
  if (body.countrySlug) {
    const { data: c } = await supabase.from('countries').select('id, name, slug, flag').eq('slug', body.countrySlug).single()
    if (!c) throw createError({ statusCode: 422, message: 'Country not found' })
    matchedCountry = c
  }

  // 3.5 Anti-spam: solo altas nuevas, antes de procesar proveedor, subir logo o escribir nada.
  if (!body.id) {
    if (await guardSubmission(event, founderEmailDomain) === 'shadow') {
      console.warn(`[Publish] shadow-rejected domain=${founderEmailDomain}`)
      return shadowStartupProfile(body, websiteUrl, matchedCategories, matchedCountry)
    }
  }

  // 4. Process Provider & MRR
  const pData = await processProviderInfo(body, event)

  // 4.5 Process Logo Upload
  if (body.logoFileBase64) {
    try {
      body.logoUrl = await uploadOptimizedLogo(body.logoFileBase64)
    } catch (e) {
      console.error('[Publish] Error optimizing/uploading logo:', e)
      throw createError({ statusCode: 400, message: 'No fue posible optimizar y guardar el logo.' })
    }
  } else if (body.logoUrl?.startsWith('data:')) {
    try {
      body.logoUrl = await uploadOptimizedLogo(body.logoUrl)
    } catch (e) {
      console.error('[Publish] Error optimizing existing data logo:', e)
      throw createError({ statusCode: 400, message: 'No fue posible optimizar y guardar el logo.' })
    }
  }

  // 5. Upsert to DB
  const finalEntry = await upsertSaasEntry(body, websiteUrl, pData, matchedCategories, matchedCountry)

  if (body.source === 'hunt' && finalEntry.created) {
    const { data: founder } = await supabase.from('founders').select('id').eq('email', body.founderEmail!.trim().toLowerCase()).maybeSingle()
    const { data: huntEntry, error: huntError } = await supabase.from('hunt_entries').upsert({
      saas_id: finalEntry.id,
      created_by_founder_id: founder?.id || null,
      status: finalEntry.status === 'published' ? 'draft' : 'pending_review',
      tagline: body.hunt!.tagline,
      long_description: body.hunt!.longDescription ?? null
    }, { onConflict: 'saas_id', ignoreDuplicates: true }).select('id,status,tagline').maybeSingle()
    if (huntError) throw createError({ statusCode: 503, statusMessage: 'Startup submitted, but Hunt draft could not be created' })
    ;(finalEntry as any).hunt = huntEntry || null
  }

  // Formulario normal con "Poner en Hunt": entrada pendiente hasta la aprobacion, o publicada ya si la startup entra verificada.
  let normalHuntPublished = false
  const normalFounderEmail = body.founderEmail?.trim().toLowerCase() || ''
  if (normalHuntTagline && finalEntry.created) {
    try {
      const { data: founder } = normalFounderEmail
        ? await supabase.from('founders').select('id').eq('email', normalFounderEmail).maybeSingle()
        : { data: null }
      const { data: huntEntry, error: huntError } = await supabase.from('hunt_entries').upsert({
        saas_id: finalEntry.id,
        created_by_founder_id: founder?.id || null,
        status: finalEntry.status === 'published' ? 'draft' : 'pending_review',
        tagline: normalHuntTagline
      }, { onConflict: 'saas_id', ignoreDuplicates: true }).select('id,status,tagline').maybeSingle()
      if (huntError) throw huntError
      if (huntEntry) {
        ;(finalEntry as any).hunt = huntEntry
        if (finalEntry.status === 'published') {
          const { data: published, error: publishError } = await supabase.rpc('hunt_publish_entry', { p_entry_id: huntEntry.id })
          if (publishError) throw publishError
          if ((published as any)?.status === 'published') {
            normalHuntPublished = true
            ;(finalEntry as any).hunt = { ...huntEntry, status: 'published' }
          }
        }
      }
    } catch (e) {
      console.error('[Publish] Error creating Hunt entry from normal form:', e)
    }
  }

  // 5.5 Notify founder upon registration
  if (finalEntry.created && body.founderEmail?.trim()) {
    const config = useRuntimeConfig()
    const siteUrl = config.public.siteUrl || 'https://factosaas.com'
    const welcomeTo = body.founderEmail.trim().toLowerCase()
    const throttleKey = `${getRequestIP(event) || 'unknown'}|${welcomeTo}`
    if (!allowWelcomeEmail(throttleKey)) {
      console.warn('[Publish] Welcome email throttled')
    } else sendFounderWelcomeEmail({
      to: welcomeTo,
      startupName: finalEntry.name || body.name || 'Tu startup',
      founderName: body.founderName || null,
      startupSlug: finalEntry.slug || '',
      siteUrl,
      isPendingReview: finalEntry.status === 'pending_review'
    }).catch(e => console.error('[Publish] Error notifying founder:', e))
  }

  // 5.6 Reactively notify Telegram channel if published
  // Startups entering through /hunt/submit are announced as hunt_launch (never new_startup)
  const huntCreated = (finalEntry as any).hunt as { id?: string; status?: string } | null | undefined
  if (finalEntry.created && finalEntry.status === 'published' && body.source === 'hunt' && huntCreated?.id && huntCreated.status === 'published') {
    new NotifierOrchestrator().notifyHuntLaunchReactive(huntCreated.id).catch(e => {
      console.error('[Publish] Error notifying Hunt launch:', e)
    })
  }
  if (normalHuntPublished) {
    new NotifierOrchestrator().notifyHuntLaunchReactive((finalEntry as any).hunt.id).catch(e => {
      console.error('[Publish] Error notifying Hunt launch:', e)
    })
  }
  if (finalEntry.created && finalEntry.status === 'published' && body.source !== 'hunt' && !normalHuntPublished) {
    const orchestrator = new NotifierOrchestrator()
    orchestrator.notifyNewStartupReactive(finalEntry.id).catch(e => {
      console.error('[Publish] Error notifying Telegram channel:', e)
    })
  }

  // 6. Notify admin if startup requires manual review
  if (finalEntry.created && finalEntry.status === 'pending_review') {
    const adminEmail = process.env.ADMIN_EMAIL || 'adevsaysinfo@gmail.com'
    const name = clampText(finalEntry.name || 'Sin nombre', 120)
    const config = useRuntimeConfig()
    const siteUrl = config.public.siteUrl || 'https://factosaas.com'
    const reviewUrl = `${siteUrl}/admin/pending`
    sendFoundersReport({
      to: adminEmail,
      subject: `[Facto] Nueva startup pendiente de revisión: ${name}`,
      html: `<!DOCTYPE html>
<html lang="es">
<head><meta charset="UTF-8" /><meta name="viewport" content="width=device-width, initial-scale=1.0" /></head>
<body style="margin:0;padding:0;background-color:#030305;font-family:'Inter',Helvetica,Arial,sans-serif;">
  <table width="100%" cellpadding="0" cellspacing="0" style="background-color:#030305;padding:48px 16px;">
    <tr><td align="center">
      <table width="100%" cellpadding="0" cellspacing="0" style="max-width:580px;background-color:#0a0a0f;border:1px solid rgba(255,255,255,0.06);border-radius:16px;overflow:hidden;">
        <tr><td style="padding:40px 40px 0 40px;text-align:center;">
          <p style="margin:0 0 20px 0;font-size:11px;font-weight:500;letter-spacing:0.2em;text-transform:uppercase;color:#00D4FF;">Facto · Admin</p>
          <h1 style="margin:0;font-family:'Playfair Display',Georgia,serif;font-size:30px;font-weight:700;color:#ffffff;line-height:1.2;">Nueva startup<br/>pendiente de revisión</h1>
        </td></tr>
        <tr><td style="padding:32px 40px 0 40px;"><div style="height:1px;background:linear-gradient(90deg,transparent,rgba(0,212,255,0.3),transparent);"></div></td></tr>
        <tr><td style="padding:32px 40px;">
          <table cellpadding="0" cellspacing="0" style="width:100%;border:1px solid rgba(255,255,255,0.06);border-radius:12px;overflow:hidden;margin-bottom:28px;">
            <tr><td style="padding:14px 20px;background:rgba(255,255,255,0.02);"><span style="font-size:10px;text-transform:uppercase;letter-spacing:0.15em;color:#606070;">Nombre</span><br/><span style="font-size:15px;color:#ffffff;font-weight:500;">${escapeHtml(name)}</span></td></tr>
            <tr><td style="padding:14px 20px;border-top:1px solid rgba(255,255,255,0.04);"><span style="font-size:10px;text-transform:uppercase;letter-spacing:0.15em;color:#606070;">Email founder</span><br/><span style="font-size:13px;color:#a0a0b0;font-weight:300;">${escapeHtml(finalEntry.founderName ?? '—')} · ${escapeHtml(body.founderEmail ?? '—')}</span></td></tr>
            <tr><td style="padding:14px 20px;border-top:1px solid rgba(255,255,255,0.04);"><span style="font-size:10px;text-transform:uppercase;letter-spacing:0.15em;color:#606070;">Sitio web</span><br/><span style="font-size:13px;color:#a0a0b0;font-weight:300;">${escapeHtml(finalEntry.websiteUrl ?? '—')}</span></td></tr>
            <tr><td style="padding:14px 20px;border-top:1px solid rgba(255,255,255,0.04);"><span style="font-size:10px;text-transform:uppercase;letter-spacing:0.15em;color:#606070;">Categoría</span><br/><span style="font-size:13px;color:#a0a0b0;font-weight:300;">${escapeHtml(finalEntry.category ?? '—')}</span></td></tr>
          </table>
          <table cellpadding="0" cellspacing="0" style="margin:0 auto;">
            <tr><td align="center" style="border-radius:999px;background-color:#ffffff;box-shadow:0 0 20px rgba(0,212,255,0.35),0 0 40px rgba(0,212,255,0.15);">
              <a href="${reviewUrl}" target="_blank" style="display:inline-block;padding:14px 32px;font-size:11px;font-weight:700;letter-spacing:0.15em;text-transform:uppercase;color:#030305;text-decoration:none;border-radius:999px;">Revisar en el panel →</a>
            </td></tr>
          </table>
        </td></tr>
        <tr><td style="padding:0 40px 40px 40px;text-align:center;border-top:1px solid rgba(255,255,255,0.04);">
          <p style="margin:24px 0 0 0;font-size:11px;font-weight:300;color:#40404f;letter-spacing:0.08em;">factosaas.com · Admin</p>
        </td></tr>
      </table>
    </td></tr>
  </table>
</body>
</html>`
    }).catch(e => console.error('[Publish] Error sending admin notification:', e))
  }

  // 7. Async Background Sync for verified SaaS
  if (!finalEntry.duplicate && pData.hasProvider && body.providerKey && body.providerSlug) {
    try {
      const { getProvider } = await import('../services/provider.factory')
      const service = getProvider(body.providerSlug as any)
      if (service.getHistory) {
        const history = await service.getHistory(body.providerKey)
        if (history) {
          let realAllTimeRevenue = 0
          let mrrVal = history.mrrSnapshot ?? pData.mrr ?? 0

          if (history.charges?.length) {
            realAllTimeRevenue = history.charges.reduce((sum: number, c: any) => sum + c.amount, 0)
          }
          if (Number.isFinite(history.revenueTotal)) realAllTimeRevenue = Number(history.revenueTotal)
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
          const cacheKey = `history:${body.providerSlug}:${finalEntry.id}`
          await storage.setItem(cacheKey, { history, timestamp: Date.now() })
          await storage.setItem(`metrics:${finalEntry.id}`, { mrr: mrrVal, revenue: allTimeRev })

          const syncedRevenue = Math.round(realAllTimeRevenue)
          await Promise.all([
            supabase.from('saas_metrics_cache').upsert({
              saas_id: finalEntry.id,
              history_cache: history,
              history_synced_at: new Date().toISOString()
            }),
            supabase.from('saas_entries').update({
              mrr: mrrVal,
              revenue: syncedRevenue
            }).eq('id', finalEntry.id)
          ])
          triggerRankingMoveCheck({ startupId: finalEntry.id, oldMrr: finalEntry.mrr, newMrr: mrrVal })
          finalEntry.mrr = mrrVal
        }
      }
    } catch (e) {
      console.error('[Publish Sync Error]:', e)
    }
  }

  return finalEntry
})
