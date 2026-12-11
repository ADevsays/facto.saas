import { supabase } from '~/server/lib/supabase'
import { assertSecret, requireMethod } from '~/server/utils/secretGuard'

export default defineEventHandler(async (event) => {
  requireMethod(event, ['GET'])
  assertSecret(event, process.env.ADMIN_SECRET_KEY, { headerNames: ['x-admin-key', 'authorization'] })

  const { data, error } = await supabase
    .from('saas_entries')
    .select(`
      id, name, slug, logo_url, website_url, founder_email, startup_type, published_at,
      categories!saas_categories ( name, slug )
    `)
    .eq('status', 'pending_review')
    .order('published_at', { ascending: false, nullsFirst: false })

  if (error) {
    console.error('[admin/pending] error:', error.message)
    throw createError({ statusCode: 500, statusMessage: 'Failed to fetch pending entries' })
  }

  return data ?? []
})
