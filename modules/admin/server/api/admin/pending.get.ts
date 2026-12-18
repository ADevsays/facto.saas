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

  const rows = data ?? []
  if (rows.length === 0) return []

  // Entrada de Hunt abierta (pendiente o borrador) de cada startup, para editar su frase al aprobar.
  const { data: huntEntries, error: huntError } = await supabase
    .from('hunt_entries')
    .select('id, saas_id, tagline')
    .in('saas_id', rows.map(row => row.id))
    .in('status', ['pending_review', 'draft'])

  if (huntError) {
    console.error('[admin/pending] hunt error:', huntError.message)
    throw createError({ statusCode: 500, statusMessage: 'Failed to fetch pending entries' })
  }

  const huntBySaas = new Map((huntEntries ?? []).map(entry => [entry.saas_id, { id: entry.id, tagline: entry.tagline ?? null }]))
  return rows.map(row => ({ ...row, hunt: huntBySaas.get(row.id) ?? null }))
})
