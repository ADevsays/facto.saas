import { triggerRankingMoveCheck } from '~/modules/notifier/server/services/ranking-move-notifier.service'
import { supabase } from '~/server/lib/supabase'
import { processProviderInfo } from '~/modules/add-saas/server/services/saas.service'
import { uploadOptimizedLogo } from '~/server/utils/logo-storage'
import { normalizeWebsiteUrl } from '~/modules/add-saas/utils/submission'
import { getFounderSessionEmail, parseBoundedText, parseHttpsUrl } from '~/modules/add-saas/server/utils/founder-guards'

const NAME_MAX = 120
const TEXT_MAX = 2000
const LIST_MAX = 50
const ITEM_MAX = 200

function readText(field: string, value: unknown, max: number): string {
  const text = parseBoundedText(value, max)
  if (text === null) {
    throw createError({ statusCode: 400, message: `Campo inválido: ${field}` })
  }
  return text
}

function readList(field: string, value: unknown): string[] {
  if (!Array.isArray(value) || value.length > LIST_MAX) {
    throw createError({ statusCode: 400, message: `Campo inválido: ${field}` })
  }
  return value.map(item => readText(field, item, ITEM_MAX)).filter(Boolean)
}

export default defineEventHandler(async (event) => {
  const token = getCookie(event, 'facto_founder_token') || getHeader(event, 'x-founder-token')
  const email = await getFounderSessionEmail(token)

  if (!email) {
    throw createError({ statusCode: 401, message: 'Session expired or invalid' })
  }

  const body = await readBody<{
    saasId: string
    name?: string
    logoUrl?: string
    logoFileBase64?: string
    websiteUrl?: string
    startupType?: string
    status?: string
    isIncognito?: boolean
    valueProposition?: string
    problemSolved?: string
    techStack?: string[]
    acquisitionChannels?: string[]
    factoMessage?: string
    faq?: { question: string; answer: string }[]
    githubRepo?: string
    countrySlug?: string
    categorySlug?: string
    categorySlugs?: string[]
    hideMrr?: boolean
    providerSlug?: string
    providerKey?: string
  }>(event)

  if (!body || typeof body.saasId !== 'string' || !body.saasId) {
    throw createError({ statusCode: 400, message: 'saasId is required' })
  }

  // Validar propiedad de la startup: cierre por defecto si no hay email de fundador
  const { data: startup, error: startupError } = await supabase
    .from('saas_entries')
    .select('id, founder_email, founder_id, slug, status, mrr, saas_categories(categories(slug)), saas_countries(countries(slug))')
    .eq('id', body.saasId)
    .single()

  if (startupError || !startup) {
    throw createError({ statusCode: 404, message: 'Startup not found' })
  }

  if (!startup.founder_email || startup.founder_email.trim().toLowerCase() !== email) {
    throw createError({ statusCode: 403, message: 'You do not have permission to edit this startup' })
  }

  if (body.status !== undefined) {
    if (typeof body.status !== 'string' || !['published', 'hidden', 'pending_review'].includes(body.status)) {
      throw createError({ statusCode: 400, message: 'Invalid startup visibility status' })
    }
    if (['published', 'hidden'].includes(body.status) && !['published', 'hidden'].includes(startup.status)) {
      throw createError({ statusCode: 403, message: 'A startup pending human review cannot change its status' })
    }
  }

  if (body.isIncognito !== undefined && typeof body.isIncognito !== 'boolean') {
    throw createError({ statusCode: 400, message: 'Campo inválido: isIncognito' })
  }
  if (body.hideMrr !== undefined && typeof body.hideMrr !== 'boolean') {
    throw createError({ statusCode: 400, message: 'Campo inválido: hideMrr' })
  }

  // Preparar payload de actualización
  const updatePayload: any = {}
  if (body.name !== undefined) {
    const name = readText('name', body.name, NAME_MAX)
    if (!name) throw createError({ statusCode: 400, message: 'El nombre no puede estar vacío' })
    updatePayload.name = name
  }

  if (body.logoFileBase64 !== undefined && typeof body.logoFileBase64 !== 'string') {
    throw createError({ statusCode: 400, message: 'Campo inválido: logoFileBase64' })
  }

  if (body.logoFileBase64) {
    try {
      updatePayload.logo_url = await uploadOptimizedLogo(body.logoFileBase64)
    } catch (error) {
      console.error('[update-startup] Error optimizing/uploading logo:', error)
      throw createError({ statusCode: 400, message: 'No fue posible optimizar y guardar el logo.' })
    }
  } else if (body.logoUrl !== undefined) {
    if (typeof body.logoUrl !== 'string') {
      throw createError({ statusCode: 400, message: 'Campo inválido: logoUrl' })
    }
    const submittedLogoUrl = body.logoUrl.trim()
    if (submittedLogoUrl.startsWith('data:')) {
      try {
        updatePayload.logo_url = await uploadOptimizedLogo(submittedLogoUrl)
      } catch (error) {
        console.error('[update-startup] Error optimizing existing data logo:', error)
        throw createError({ statusCode: 400, message: 'No fue posible optimizar y guardar el logo.' })
      }
    } else if (!submittedLogoUrl) {
      updatePayload.logo_url = null
    } else {
      const logoUrl = parseHttpsUrl(submittedLogoUrl, TEXT_MAX)
      if (!logoUrl) throw createError({ statusCode: 400, message: 'El logo debe ser una URL https válida' })
      updatePayload.logo_url = logoUrl
    }
  }

  if (body.websiteUrl !== undefined) {
    if (body.websiteUrl === null || body.websiteUrl === '') {
      updatePayload.website_url = null
    } else {
      if (typeof body.websiteUrl !== 'string' || body.websiteUrl.length > TEXT_MAX) {
        throw createError({ statusCode: 400, message: 'Campo inválido: websiteUrl' })
      }
      try {
        updatePayload.website_url = normalizeWebsiteUrl(body.websiteUrl)
      } catch {
        throw createError({ statusCode: 400, message: 'La URL del sitio no es válida' })
      }
    }
  }
  if (body.startupType !== undefined) updatePayload.startup_type = readText('startupType', body.startupType, NAME_MAX) || null
  if (body.status !== undefined && ['published', 'hidden'].includes(body.status)) updatePayload.status = body.status
  if (body.isIncognito !== undefined) updatePayload.is_incognito = body.isIncognito
  if (body.valueProposition !== undefined) updatePayload.value_proposition = readText('valueProposition', body.valueProposition, TEXT_MAX) || null
  if (body.problemSolved !== undefined) updatePayload.problem_solved = readText('problemSolved', body.problemSolved, TEXT_MAX) || null
  if (body.techStack !== undefined) updatePayload.tech_stack = readList('techStack', body.techStack)
  if (body.acquisitionChannels !== undefined) updatePayload.acquisition_channels = readList('acquisitionChannels', body.acquisitionChannels)
  if (body.factoMessage !== undefined) updatePayload.facto_message = readText('factoMessage', body.factoMessage, TEXT_MAX) || null
  if (body.faq !== undefined) {
    if (!Array.isArray(body.faq) || body.faq.length > LIST_MAX) {
      throw createError({ statusCode: 400, message: 'Campo inválido: faq' })
    }
    updatePayload.faq = body.faq.map(item => ({
      question: readText('faq.question', item?.question, TEXT_MAX),
      answer: readText('faq.answer', item?.answer, TEXT_MAX),
    }))
  }
  if (body.githubRepo !== undefined) updatePayload.github_repo = readText('githubRepo', body.githubRepo, ITEM_MAX) || null

  // Manejo de MRR (ocultar o conectar nuevo proveedor)
  if (body.hideMrr === true) {
    updatePayload.mrr = null
  }

  if (body.providerSlug && body.providerKey) {
    if (typeof body.providerSlug !== 'string' || typeof body.providerKey !== 'string') {
      throw createError({ statusCode: 400, message: 'Campo inválido: providerKey' })
    }
    const pData = await processProviderInfo({
      providerSlug: body.providerSlug,
      providerKey: body.providerKey
    } as any, event)

    if (!pData.hasProvider || !pData.providerId) {
      throw createError({ statusCode: 400, message: 'Invalid provider key or could not verify MRR' })
    }

    updatePayload.provider_id = pData.providerId
    updatePayload.provider_key_encrypted = pData.providerKeyEncrypted
    if (pData.mrr !== null) updatePayload.mrr = pData.mrr
    if (pData.currency) updatePayload.currency = pData.currency

    // Sync metrics history in background
    ;(async () => {
      try {
        const { getProvider } = await import('~/modules/add-saas/server/services/provider.factory')
        const service = getProvider(body.providerSlug as any)
        if (service && service.getHistory) {
          const history = await service.getHistory(body.providerKey!)
          if (history) {
            await supabase
              .from('saas_metrics_cache')
              .upsert({
                saas_id: body.saasId,
                history_cache: history,
                history_synced_at: new Date().toISOString()
              })
          }
        }
      } catch (e) {
        console.error('[update-startup] Background history sync error:', e)
      }
    })()
  }

  // Actualizar tabla saas_entries
  const { error: updateError } = await supabase
    .from('saas_entries')
    .update(updatePayload)
    .eq('id', body.saasId)

  if (updateError) {
    console.error('[update-startup] Error updating saas_entries:', updateError)
    throw createError({ statusCode: 500, message: 'Failed to update startup details' })
  }

  if (typeof updatePayload.mrr === 'number') {
    triggerRankingMoveCheck({ startupId: body.saasId, oldMrr: (startup as any).mrr ?? null, newMrr: updatePayload.mrr })
  }

  // Actualizar país si se envió
  if (body.countrySlug !== undefined && body.countrySlug !== null) {
    const countrySlug = readText('countrySlug', body.countrySlug, 60)
    const { data: country } = await supabase
      .from('countries')
      .select('id')
      .eq('slug', countrySlug)
      .single()

    if (country) {
      // Insertar primero y borrar después: si algo falla, la startup no se queda sin país.
      const { data: current } = await supabase.from('saas_countries').select('country_id').eq('saas_id', body.saasId)
      const hasIt = (current || []).some((r: any) => r.country_id === country.id)
      if (!hasIt) {
        const { error: insErr } = await supabase.from('saas_countries').insert({ saas_id: body.saasId, country_id: country.id })
        if (insErr) throw createError({ statusCode: 500, message: 'Failed to update country' })
      }
      await supabase.from('saas_countries').delete().eq('saas_id', body.saasId).neq('country_id', country.id)
    }
  }

  // Actualizar categorías si se enviaron
  if (body.categorySlugs !== undefined || body.categorySlug !== undefined) {
    let slugs: string[] = []
    if (body.categorySlugs !== undefined) {
      slugs = readList('categorySlugs', body.categorySlugs)
    } else if (body.categorySlug) {
      slugs = readList('categorySlug', [body.categorySlug])
    }

    // Diff: insertar las nuevas antes de borrar las que sobran, para no dejar la startup sin categorías si algo falla.
    let wantedIds: string[] = []
    if (slugs.length > 0) {
      const { data: cats, error: catsErr } = await supabase
        .from('categories')
        .select('id, slug')
        .in('slug', slugs)
      if (catsErr) throw createError({ statusCode: 500, message: 'Failed to update categories' })
      wantedIds = (cats || []).map((c: any) => c.id)
    }

    const { data: currentCats } = await supabase.from('saas_categories').select('category_id').eq('saas_id', body.saasId)
    const currentIds = new Set((currentCats || []).map((r: any) => r.category_id))
    const toInsert = wantedIds.filter(id => !currentIds.has(id))
    if (toInsert.length > 0) {
      const { error: insErr } = await supabase
        .from('saas_categories')
        .insert(toInsert.map(id => ({ saas_id: body.saasId, category_id: id })))
      if (insErr) throw createError({ statusCode: 500, message: 'Failed to update categories' })
    }
    const toDelete = [...currentIds].filter(id => !wantedIds.includes(id as string))
    if (toDelete.length > 0) {
      await supabase.from('saas_categories').delete().eq('saas_id', body.saasId).in('category_id', toDelete)
    }
  }

  return { success: true }
})
