import { supabase } from '~/server/lib/supabase'
import { assertSecret, requireMethod } from '~/server/utils/secretGuard'
import { fetchWebsiteMetaDescription } from '~/modules/add-saas/server/utils/scraper'
import { taglineFromDescription } from '~/modules/hunt/utils/tagline'

/** Sugiere una frase de Hunt para una startup pendiente a partir de la meta descripción de su web. */
export default defineEventHandler(async (event) => {
  requireMethod(event, ['POST'])
  assertSecret(event, process.env.ADMIN_SECRET_KEY, { headerNames: ['x-admin-key', 'authorization'] })

  const body = await readBody<{ saasId?: string }>(event)
  if (!body?.saasId || !/^[0-9a-f-]{36}$/i.test(body.saasId)) {
    throw createError({ statusCode: 400, statusMessage: 'saasId is required' })
  }

  const { data: entry, error } = await supabase
    .from('saas_entries')
    .select('website_url, value_proposition')
    .eq('id', body.saasId)
    .maybeSingle()
  if (error) throw createError({ statusCode: 503, statusMessage: 'Unable to load startup' })
  if (!entry) throw createError({ statusCode: 404, statusMessage: 'Startup not found' })

  const fromProfile = taglineFromDescription(entry.value_proposition)
  if (fromProfile) return { tagline: fromProfile, source: 'profile' }
  if (!entry.website_url) return { tagline: null, source: null }

  const description = await fetchWebsiteMetaDescription(entry.website_url)
  return { tagline: taglineFromDescription(description), source: description ? 'website' : null }
})
