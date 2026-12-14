import { supabase } from '~/server/lib/supabase'
import { getFounderSessionEmail } from '~/modules/add-saas/server/utils/founder-guards'

const SLUG_MAX = 200

/** Comprueba que la sesión de fundador es dueña de la startup indicada. 404 si no lo es, para no revelar que existe. */
export default defineEventHandler(async (event) => {
  setHeader(event, 'Cache-Control', 'private, no-store')

  const token = getCookie(event, 'facto_founder_token') || getHeader(event, 'x-founder-token')
  const email = await getFounderSessionEmail(token)
  if (!email) {
    throw createError({ statusCode: 401, statusMessage: 'Founder session required' })
  }

  let slug = ''
  try {
    slug = decodeURIComponent(getRouterParam(event, 'slug') || '').trim()
  } catch {
    slug = ''
  }
  if (!slug || slug.length > SLUG_MAX) {
    throw createError({ statusCode: 404, statusMessage: 'Not found' })
  }

  const { data: rows, error } = await supabase
    .from('saas_entries')
    .select('id,slug,founder_email,founder_id')
    .eq('slug', slug)
  if (error) {
    throw createError({ statusCode: 500, statusMessage: 'Ownership check failed' })
  }

  const { data: founder } = await supabase.from('founders').select('id').eq('email', email).maybeSingle()
  const founderId = founder?.id || null

  const owned = (rows || []).find((row: any) =>
    row.founder_email?.trim().toLowerCase() === email || (!!founderId && row.founder_id === founderId)
  )
  if (!owned) {
    throw createError({ statusCode: 404, statusMessage: 'Not found' })
  }

  return { id: owned.id, slug: owned.slug }
})
