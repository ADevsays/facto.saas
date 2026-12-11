import { supabase } from '~/server/lib/supabase'
import { getFounderSessionEmail } from '~/modules/add-saas/server/utils/founder-guards'

// Misma respuesta para: sin sesion, startup inexistente, sin email registrado o email distinto.
const NOT_VERIFIED = { verified: false, message: 'No pudimos verificar que seas el fundador de esta startup.' }

export default defineEventHandler(async (event) => {
  const body = await readBody<{ slug?: unknown }>(event)

  if (!body || typeof body.slug !== 'string' || !body.slug) {
    throw createError({ statusCode: 400, message: 'slug is required' })
  }

  // La prueba de posesion es la sesion de fundador creada tras verificar un OTP, no un email escrito.
  const sessionEmail = await getFounderSessionEmail(getCookie(event, 'facto_founder_token') || getHeader(event, 'x-founder-token'))
  if (!sessionEmail) return NOT_VERIFIED

  const { data: entry, error } = await supabase
    .from('saas_entries')
    .select(`
      id, name, slug, logo_url, website_url, founder_name, founder_email,
      startup_type, is_incognito, mrr, currency,
      categories!saas_categories ( name, slug ),
      payment_providers ( slug )
    `)
    .eq('slug', body.slug)
    .eq('status', 'published')
    .maybeSingle()

  if (error || !entry || !entry.founder_email) return NOT_VERIFIED
  if (entry.founder_email.trim().toLowerCase() !== sessionEmail) return NOT_VERIFIED

  const categories = (entry.categories as { name: string; slug: string }[]) || []

  return {
    verified: true,
    saasData: {
      id: entry.id,
      name: entry.name,
      websiteUrl: entry.website_url,
      founderName: entry.founder_name,
      founderEmail: entry.founder_email,
      categorySlugs: categories.map((c: { slug: string }) => c.slug),
      logoUrl: entry.logo_url,
      startupType: entry.startup_type,
      providerSlug: (entry.payment_providers as any)?.slug || null,
    }
  }
})
