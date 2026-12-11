import { supabase } from '~/server/lib/supabase'
import { normalizeEmail } from '~/modules/add-saas/server/utils/founder-guards'

const STARTUP_COLUMNS = `
      id, name, slug, logo_url, website_url, startup_type, status, is_incognito, mrr, currency, views, published_at,
      value_proposition, problem_solved, tech_stack, acquisition_channels, facto_message, faq, github_repo,
      categories!saas_categories ( name, slug ),
      countries!saas_countries ( name, slug, flag, iso_code ),
      payment_providers ( slug )
    `

const FALLBACK_STARTUP_COLUMNS = `
        id, name, slug, logo_url, website_url, startup_type, status, is_incognito, mrr, currency, views, published_at,
        categories!saas_categories ( name, slug ),
        countries!saas_countries ( name, slug, flag, iso_code ),
        payment_providers ( slug )
      `

/** Startups del fundador: una consulta por email exacto y otra por founder_id, sin interpolar texto en filtros. */
async function fetchFounderStartups(columns: string, email: string, founderId: string | null) {
  const byEmail = await supabase.from('saas_entries').select(columns).eq('founder_email', email)
  if (byEmail.error) return byEmail

  let rows: any[] = byEmail.data || []
  if (founderId) {
    const byId = await supabase.from('saas_entries').select(columns).eq('founder_id', founderId)
    if (byId.error) return byId
    const seen = new Set(rows.map(row => row.id))
    rows = [...rows, ...(byId.data || []).filter((row: any) => !seen.has(row.id))]
  }
  return { data: rows, error: null }
}

export default defineEventHandler(async (event) => {
  const token = getCookie(event, 'facto_founder_token') || getHeader(event, 'x-founder-token')

  if (!token || typeof token !== 'string') {
    return { authenticated: false, founder: null, startups: [] }
  }

  // Buscar sesión en base de datos
  const { data: session, error: sessionError } = await supabase
    .from('founder_sessions')
    .select('founder_email, expires_at')
    .eq('token', token)
    .maybeSingle()

  if (sessionError || !session) {
    deleteCookie(event, 'facto_founder_token')
    return { authenticated: false, founder: null, startups: [] }
  }

  // Verificar expiración
  if (!session.expires_at || new Date(session.expires_at) < new Date()) {
    await supabase.from('founder_sessions').delete().eq('token', token)
    deleteCookie(event, 'facto_founder_token')
    return { authenticated: false, founder: null, startups: [] }
  }

  const email = normalizeEmail(session.founder_email)
  if (!email) {
    deleteCookie(event, 'facto_founder_token')
    return { authenticated: false, founder: null, startups: [] }
  }

  // Obtener perfil del fundador
  const { data: founder } = await supabase
    .from('founders')
    .select('id, email, name, avatar_url, bio, twitter_url, linkedin_url, instagram_url, country_slug, created_at')
    .eq('email', email)
    .maybeSingle()

  // Startups del fundador por email o founder_id
  let result = await fetchFounderStartups(STARTUP_COLUMNS, email, founder?.id ?? null)
  if (result.error && result.error.code === '42703') {
    result = await fetchFounderStartups(FALLBACK_STARTUP_COLUMNS, email, founder?.id ?? null)
  }
  const startups = result.error ? [] : (result.data || [])

  return {
    authenticated: true,
    email,
    founder: founder || { email, name: null, avatar_url: null, bio: null, twitter_url: null, linkedin_url: null, instagram_url: null, country_slug: null },
    startups
  }
})
