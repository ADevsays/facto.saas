import {
  escapeHtml,
  formatCurrency,
  formatCurrencyDelta,
  formatPercentage,
  formatInteger,
  formatDateSpanish,
  buildUtmLink,
  buildUtmUrl
} from './html.formatter'
import { NOTIFIER_CONFIG } from '../../../const/config'
import { AD_SLOT_COUNT, getAdSlotNextPrice } from '../../../../ads/const/slots'
import type {
  NewStartupPayload,
  CountryRecordPayload,
  RankingMovePayload,
  VisitsRecordPayload,
  VisitsMilestonePayload,
  DailyDigestPayload,
  OpportunityPayload,
  OpportunityScoreDetail,
  AdSlotTakenPayload
} from '../../../types'

export interface RenderResult {
  text: string
  valid: boolean
  skipReason?: string
}

const NAME_MAX_LENGTH = 80
const CATEGORY_MAX_LENGTH = 80
const DESCRIPTION_MAX_LENGTH = 200

// Recorta por puntos de código (sin partir pares sustitutos) y colapsa espacios.
function clipText(value: string | null | undefined, max: number): string {
  const clean = String(value ?? '').replace(/\s+/g, ' ').trim()
  const chars = Array.from(clean)
  return chars.length > max ? `${chars.slice(0, max - 1).join('')}…` : clean
}

/**
 * Template for New Startup(s) event.
 */
export function renderNewStartupMessage(payload: NewStartupPayload): RenderResult {
  if (!payload?.startups || payload.startups.length === 0) {
    return { text: '', valid: false, skipReason: 'No startups provided in payload' }
  }

  const validStartups = payload.startups.filter(s => s.name && s.name.trim().length > 0)
  if (validStartups.length === 0) {
    return { text: '', valid: false, skipReason: 'All startups lack a valid name' }
  }

  if (validStartups.length === 1) {
    const s = validStartups[0]
    const name = escapeHtml(clipText(s.name, NAME_MAX_LENGTH))
    const category = escapeHtml(clipText(s.category || 'Software', CATEGORY_MAX_LENGTH))
    const country = s.country ? `${s.countryFlag ? `${s.countryFlag} ` : ''}${escapeHtml(s.country)}` : null

    // Description snippet formatted with ellipsis (nunca para incógnito)
    let descLine = ''
    if (!s.isIncognito && s.description && s.description.trim()) {
      const cleanDesc = clipText(s.description, DESCRIPTION_MAX_LENGTH)
      const truncated = cleanDesc.length > 120 ? `${cleanDesc.substring(0, 117)}...` : (cleanDesc.endsWith('...') ? cleanDesc : `${cleanDesc.replace(/\.+$/, '')}...`)
      descLine = `\n\n<i>"${escapeHtml(truncated)}"</i>`
    }

    const metaParts = [country, `Categoría: ${category}`].filter(Boolean).join(' • ')
    const metaLine = metaParts ? `\n\n📍 ${metaParts}` : ''

    let mrrLine = ''
    if (s.isIncognito) {
      mrrLine = '\n🔒 MRR en modo privado'
    } else if (s.mrr !== null && s.mrr !== undefined && !Number.isNaN(s.mrr)) {
      mrrLine = `\n💵 MRR verificado: <b>${formatCurrency(s.mrr)} / mes</b>`
    }

    let rankLine = ''
    if (s.rank && !s.isIncognito) {
      if (s.rank === 1) {
        rankLine = '\n🥇 <b>#1 en el ranking global de Facto</b>'
      } else if (s.rank <= 3) {
        rankLine = `\n🏆 <b>#${s.rank} en el ranking global</b> (¡Top 3!)`
      } else if (s.rank <= 10) {
        rankLine = `\n🔥 <b>#${s.rank} en el ranking global</b> (¡Top 10!)`
      } else {
        rankLine = `\n📊 Posición en el ranking: <b>#${s.rank}</b>${s.totalRanked ? ` de ${s.totalRanked}` : ''}`
      }
    }

    const saasUrl = s.isIncognito
      ? buildUtmUrl('/ranking', 'new_startup')
      : buildUtmUrl(`/saas/${s.slug}`, 'new_startup')
    const ctaLink = s.isIncognito
      ? `<a href="${saasUrl}">Explora el ranking en vivo →</a>`
      : `<a href="${saasUrl}">Conoce todas sus métricas y evolución aquí →</a>`

    const titlePrefix = s.isIncognito
      ? '¡Nueva startup en Facto! Un nuevo proyecto acaba de sumarse a la plataforma en modo privado.'
      : `¡Nueva startup en Facto! <b>${name}</b> acaba de sumarse a la plataforma.`

    const text = `${titlePrefix}${descLine}${metaLine}${mrrLine}${rankLine}\n\n👉 ${ctaLink}`

    return { text, valid: true }
  }

  // Batch mode
  const header = `¡Nuevas startups en Facto! Se acaban de sumar <b>${validStartups.length} proyectos</b> al ranking:`

  const items = validStartups.map(s => {
    const name = escapeHtml(s.isIncognito ? 'Startup anónima' : clipText(s.name, NAME_MAX_LENGTH))
    const category = escapeHtml(clipText(s.category || 'Software', CATEGORY_MAX_LENGTH))
    const country = s.country ? `${s.countryFlag ? `${s.countryFlag} ` : ''}${escapeHtml(s.country)}` : null
    const metaParts = [category, country].filter(Boolean).join(', ')

    let mrrStr = ''
    if (s.isIncognito) {
      mrrStr = ' • MRR privado'
    } else if (s.mrr !== null && s.mrr !== undefined && !Number.isNaN(s.mrr)) {
      mrrStr = ` • MRR: ${formatCurrency(s.mrr)}`
    }

    const rankStr = s.rank && !s.isIncognito ? ` • #${s.rank}` : ''

    let snippet = ''
    if (!s.isIncognito && s.description && s.description.trim()) {
      const clean = clipText(s.description, DESCRIPTION_MAX_LENGTH)
      const truncated = clean.length > 60 ? `${clean.substring(0, 57)}...` : clean
      snippet = ` — <i>"${escapeHtml(truncated)}"</i>`
    }

    // Incógnito: sin enlace a su ficha (no tiene página pública).
    const link = s.isIncognito ? name : buildUtmLink(`/saas/${s.slug}`, 'new_startup', name)
    return `• ${link} (${metaParts}${mrrStr}${rankStr})${snippet}`
  })

  const rankingUrl = buildUtmUrl('/ranking', 'new_startup')
  const rankingCta = `<a href="${rankingUrl}">Explora las métricas y el ranking completo →</a>`
  const text = `${header}\n\n${items.join('\n')}\n\n👉 ${rankingCta}`

  return { text, valid: true }
}

/**
 * Template for Country Record event.
 */
export function renderCountryRecordMessage(payload: CountryRecordPayload): RenderResult {
  if (!payload?.countryName || !payload.newValue) {
    return { text: '', valid: false, skipReason: 'Country record missing name or value' }
  }

  const flag = payload.countryFlag ? `${payload.countryFlag} ` : ''
  const country = escapeHtml(payload.countryName)
  const metricName = payload.metric === 'revenue' ? 'facturación histórica' : 'startups registradas'
  const valueFormatted = payload.metric === 'revenue'
    ? formatCurrency(payload.newValue)
    : `${formatInteger(payload.newValue)} startups`

  const growth = payload.growthPercentage > 0
    ? ` (+${Math.round(payload.growthPercentage)}%)`
    : ''

  const header = `🏆 <b>Nuevo récord en ${flag}${country}</b>`
  const body = `Alcanza un nuevo máximo de ${metricName}: <b>${valueFormatted}</b>${growth}.`
  const cta = buildUtmLink(`/paises/${payload.countrySlug}`, 'country_record', `Ver ranking de ${country}`)

  const text = `${header}\n\n${body}\n\n👉 ${cta}`
  return { text, valid: true }
}

/**
 * Template for Ranking Move(s) event.
 */
export function renderRankingMoveMessage(payload: RankingMovePayload): RenderResult {
  if (!payload?.moves || payload.moves.length === 0) {
    return { text: '', valid: false, skipReason: 'No ranking moves provided' }
  }

  const validMoves = payload.moves.filter(m => m.name && m.newRank > 0)
  if (validMoves.length === 0) {
    return { text: '', valid: false, skipReason: 'No valid moves in ranking payload' }
  }

  const header = `📈 <b>Movimientos destacados en el ranking</b>`
  const items = validMoves.map(m => {
    const name = escapeHtml(m.name)
    const flag = m.countryFlag ? `${m.countryFlag} ` : ''
    const link = buildUtmLink(`/saas/${m.slug}`, 'ranking_move', name)

    if (m.overtookName) {
      return `• ${flag}${link} adelanta a ${escapeHtml(m.overtookName)} y sube al <b>#${m.newRank}</b>`
    }
    const diff = m.previousRank > 0 ? ` (+${m.previousRank - m.newRank} puestos)` : ''
    return `• ${flag}${link} sube al <b>#${m.newRank}</b>${diff}`
  })

  const cta = buildUtmLink('/ranking', 'ranking_move', 'Ver ranking completo')
  const text = `${header}\n\n${items.join('\n')}\n\n👉 ${cta}`
  return { text, valid: true }
}

/**
 * Template for Visits Record event.
 */
export function renderVisitsRecordMessage(payload: VisitsRecordPayload): RenderResult {
  if (!payload?.totalVisits || payload.totalVisits <= 0) {
    return { text: '', valid: false, skipReason: 'Invalid visits count' }
  }

  const formattedVisits = formatInteger(payload.totalVisits)
  const growth = payload.growthPercentage > 0 ? ` (+${Math.round(payload.growthPercentage)}%)` : ''

  const header = `🔥 <b>Récord de visitas diarias en Facto</b>`
  const body = `La plataforma alcanzó un nuevo máximo histórico de <b>${formattedVisits}</b> visitas en un día${growth}.`
  const cta = buildUtmLink('/ranking', 'visits_record', 'Explorar startups')

  const text = `${header}\n\n${body}\n\n👉 ${cta}`
  return { text, valid: true }
}

/**
 * Template for Standalone Exceptional Opportunity.
 */
export function renderOpportunityMessage(payload: OpportunityPayload): RenderResult {
  const opp = payload?.opportunity
  if (!opp?.name || !opp.slug) {
    return { text: '', valid: false, skipReason: 'Opportunity payload missing startup name/slug' }
  }

  const name = escapeHtml(opp.name)
  const category = escapeHtml(opp.category || 'Software')
  const country = opp.country ? `${opp.countryFlag ? `${opp.countryFlag} ` : ''}${escapeHtml(opp.country)}` : ''
  const meta = [category, country].filter(Boolean).join(', ')

  const link = buildUtmLink(`/saas/${opp.slug}`, 'opportunity', name)
  const header = `💡 <b>Oportunidad destacada: ${name}</b>`
  const metaLine = meta ? `(${meta})` : ''

  const reasonsText = opp.reasons && opp.reasons.length > 0
    ? opp.reasons.map(r => `• ${escapeHtml(r)}`).join('\n')
    : `• Crecimiento destacado en la plataforma`

  let mrrInfo = ''
  if (opp.currentMrr !== null && opp.currentMrr !== undefined) {
    mrrInfo = `\nMRR actual: <b>${formatCurrency(opp.currentMrr)}</b>`
  }

  const disclaimer = `<i>${escapeHtml(NOTIFIER_CONFIG.financialDisclaimer)}</i>`
  const cta = buildUtmLink(`/saas/${opp.slug}`, 'opportunity', 'Ver perfil de la startup')

  const text = `${header} ${metaLine}\n${mrrInfo}\n\n<b>Por qué destaca:</b>\n${reasonsText}\n\n👉 ${cta}\n\n${disclaimer}`
  return { text, valid: true }
}

/**
 * Template for Daily Digest.
 */
export function renderDailyDigestMessage(payload: DailyDigestPayload): RenderResult {
  if (!payload) {
    return { text: '', valid: false, skipReason: 'Digest payload is missing' }
  }

  const header = `🗓 <b>Resumen de Facto — ${escapeHtml(payload.dateStr)}</b>`

  if (payload.isQuietDay) {
    const quietBody = `Hoy ha sido un día tranquilo en el ecosistema. Todas las métricas se mantienen estables.`
    const totalRev = payload.globalRevenue > 0
      ? `\n• Facturación global activa: <b>${payload.globalRevenueFormatted}</b>`
      : ''
    const statsUrl = buildUtmUrl('/stats', 'daily_digest')
    const cta = `<a href="${statsUrl}">Ver estadísticas actualizadas →</a>`
    const text = `${header}\n\n${quietBody}${totalRev}\n\n👉 ${cta}`
    return { text, valid: true }
  }

  const sections: string[] = []

  // 1. New startups section
  if (payload.newStartupsCount > 0) {
    const countryCounts: Record<string, number> = {}
    for (const s of payload.newStartupsSummary) {
      const c = s.country || 'Global'
      countryCounts[c] = (countryCounts[c] || 0) + 1
    }
    const countryBreakdown = Object.entries(countryCounts)
      .map(([c, count]) => `${count} ${escapeHtml(c)}`)
      .join(', ')

    const suffix = countryBreakdown ? ` (${countryBreakdown})` : ''
    sections.push(`• <b>${payload.newStartupsCount}</b> ${payload.newStartupsCount === 1 ? 'startup nueva' : 'startups nuevas'}${suffix}`)
  }

  // 2. Global revenue & delta
  if (payload.globalRevenue > 0) {
    const deltaStr = payload.globalRevenueChange !== 0
      ? ` (${formatCurrencyDelta(payload.globalRevenueChange)})`
      : ''
    sections.push(`• Total facturado global: <b>${payload.globalRevenueFormatted}</b>${deltaStr}`)
  }

  // 3. Country top movers
  if (payload.topCountryMovers && payload.topCountryMovers.length > 0) {
    const moverText = payload.topCountryMovers.slice(0, 2).map(m => {
      const flag = m.countryFlag ? `${m.countryFlag} ` : ''
      return `${flag}${escapeHtml(m.country)} (${m.revenueChangeFormatted})`
    }).join(', ')
    sections.push(`• Países en alza: ${moverText}`)
  }

  // 4. Visits vs 7-day average
  if (payload.visitsSummary && payload.visitsSummary.todayVisits > 0) {
    const change = formatPercentage(payload.visitsSummary.changePercentage)
    const visitsFormatted = formatInteger(payload.visitsSummary.todayVisits)
    sections.push(`• Visitas: <b>${visitsFormatted}</b> (${change} vs. prom. 7 días)`)
  }

  // 5. Opportunities section
  let oppsBlock = ''
  if (payload.opportunities && payload.opportunities.length > 0) {
    const oppItems = payload.opportunities.slice(0, NOTIFIER_CONFIG.opportunity.maxPerDigest).map((opp, idx) => {
      const name = escapeHtml(opp.name)
      const category = escapeHtml(opp.category || 'Software')
      const country = opp.country ? `${opp.countryFlag ? `${opp.countryFlag} ` : ''}${escapeHtml(opp.country)}` : ''
      const meta = [category, country].filter(Boolean).join(', ')
      const primaryReason = opp.reasons?.[0] ? escapeHtml(opp.reasons[0]) : 'Crecimiento destacado'
      const link = buildUtmLink(`/saas/${opp.slug}`, 'daily_digest', name)

      return `${idx + 1}. ${link} (${meta}): ${primaryReason}`
    })

    oppsBlock = `\n\n💡 <b>Oportunidades del día</b>\n${oppItems.join('\n')}\n<i>${escapeHtml(NOTIFIER_CONFIG.financialDisclaimer)}</i>`
  }

  const statsUrl = buildUtmUrl('/stats', 'daily_digest')
  const cta = `<a href="${statsUrl}">Ver todas las estadísticas y métricas del ecosistema →</a>`
  const text = `${header}\n\n${sections.join('\n')}${oppsBlock}\n\n👉 ${cta}`

  return { text, valid: true }
}

/**
 * Template for Visits Milestone event.
 */
export function renderVisitsMilestoneMessage(payload: VisitsMilestonePayload): RenderResult {
  if (!payload?.name || !payload.milestone) {
    return { text: '', valid: false, skipReason: 'Visits milestone missing name or milestone' }
  }

  const name = escapeHtml(payload.name)
  const formattedMilestone = payload.formattedMilestone || String(payload.milestone)
  const category = escapeHtml(payload.category || 'Software')
  const country = payload.country ? `${payload.countryFlag ? `${payload.countryFlag} ` : ''}${escapeHtml(payload.country)}` : null

  const metaParts = [country, `Categoría: ${category}`].filter(Boolean).join(' • ')
  const metaLine = metaParts ? `\n\n📍 ${metaParts}` : ''

  let mrrLine = ''
  if (payload.isIncognito) {
    mrrLine = '\n🔒 MRR en modo privado'
  } else if (payload.mrr !== null && payload.mrr !== undefined && !Number.isNaN(payload.mrr)) {
    mrrLine = `\n💵 MRR verificado: <b>${formatCurrency(payload.mrr)} / mes</b>`
  }

  const saasUrl = payload.isIncognito
    ? buildUtmUrl('/ranking', 'visits_milestone')
    : buildUtmUrl(`/saas/${payload.slug}?h=mile`, 'visits_milestone')
  const ctaLink = payload.isIncognito
    ? `<a href="${saasUrl}">Explora el ranking en vivo →</a>`
    : `<a href="${saasUrl}">Conoce su perfil y evolución aquí →</a>`

  const title = payload.isIncognito
    ? `🎯 <b>¡Nuevo hito de visitas en Facto!</b>\n\nUn proyecto en modo privado acaba de alcanzar las <b>${formattedMilestone} visitas</b> en la plataforma 🚀`
    : `🎯 <b>¡Nuevo hito de visitas en Facto!</b>\n\n<b>${name}</b> acaba de alcanzar las <b>${formattedMilestone} visitas</b> en la plataforma 🚀`

  const text = `${title}${metaLine}${mrrLine}\n\n👉 ${ctaLink}`

  return { text, valid: true }
}

/** Where an ad slot is shown, by number (see modules/ads/const/slots.ts). */
export function describeAdSlotLocation(position: number): string {
  if (position === 1) return 'el riel izquierdo y destacado dentro de la lista de Facto Hunt'
  if (position > AD_SLOT_COUNT - 2) return 'la columna derecha de cada página'
  return 'el riel izquierdo de cada página'
}

/**
 * Template for Ad Slot Taken event (auction FOMO). Never renders emails.
 */
export function renderAdSlotTakenMessage(payload: AdSlotTakenPayload): RenderResult {
  const cta = buildUtmLink(
    NOTIFIER_CONFIG.adSlot.ctaPath,
    NOTIFIER_CONFIG.adSlot.utmCampaign,
    'Ver puestos y precios →'
  )

  if (payload?.kind === 'summary') {
    const count = Number(payload.count) || 0
    if (count <= 0) {
      return { text: '', valid: false, skipReason: 'Ad slot summary without count' }
    }
    const positions = Array.from(new Set((payload.positions || []).filter(p => Number.isFinite(p))))
      .sort((a, b) => a - b)
      .map(p => `#${p}`)
    const posLine = positions.length ? ` (${positions.join(', ')})` : ''
    const text = `🔥 <b>Movimiento en los anuncios de Facto</b>\n\n` +
      `<b>${count} puestos</b> de anuncio cambiaron de manos en la última hora${posLine}.\n\n` +
      `Hay ${AD_SLOT_COUNT} puestos fijos en los laterales de todas las páginas, frente a +6000 visitas semanales. ` +
      `Pago único, sin mensualidades; cada puesto sigue activo hasta que alguien supere su puja.\n\n👉 ${cta}`
    return { text, valid: true }
  }

  const position = Number(payload?.position)
  const price = Number(payload?.price)
  if (!Number.isFinite(position) || position < 1 || !Number.isFinite(price) || price <= 0) {
    return { text: '', valid: false, skipReason: 'Ad slot payload missing position or price' }
  }
  const nextPrice = Number.isFinite(Number(payload.nextPrice)) && Number(payload.nextPrice) > price
    ? Number(payload.nextPrice)
    : getAdSlotNextPrice(position, price)

  const who = payload.adName && payload.adName.trim()
    ? `<b>${escapeHtml(payload.adName.trim())}</b>`
    : 'Alguien'
  const where = describeAdSlotLocation(position)

  const title = payload.wasOutbid
    ? `⚔️ <b>Puesto #${position} superado</b>\n\n${who} pujó ${formatCurrency(price)} y se queda el anuncio en ${where}.`
    : `📢 <b>Puesto #${position} ocupado</b>\n\n${who} lo tomó por ${formatCurrency(price)} y ya aparece en ${where}.`

  const tail = payload.wasOutbid
    ? `Recuperarlo cuesta desde <b>${formatCurrency(nextPrice)}</b>, pago único y activo hasta que alguien vuelva a superar la puja.`
    : `Para quitárselo hay que pujar desde <b>${formatCurrency(nextPrice)}</b>, pago único. Si nadie lo supera, sigue activo.`

  return { text: `${title}\n\n${tail}\n\n👉 ${cta}`, valid: true }
}

export * from './hunt.templates'

// --- Smart digest + Facto Hunt weekly recap ---
import type { HuntWeeklyRecapPayload, SmartDigestPayload } from '../../../types'

const HUNT_MEDALS = ['🥇', '🥈', '🥉']

function huntRecapBody(payload: HuntWeeklyRecapPayload, campaign: string): string {
  const podium = payload.podium.map((e, i) =>
    `${HUNT_MEDALS[i]} ${buildUtmLink(`/saas/${e.slug}`, campaign, e.name)} — <b>${formatInteger(e.voteScore)}</b> votos`
  ).join('\n')
  const rest = payload.top10.slice(3).map(e => `${e.rank}. ${escapeHtml(e.name)} (${formatInteger(e.voteScore)})`).join('\n')
  const stats = `🚀 <b>${formatInteger(payload.launchesCount)}</b> ${payload.launchesCount === 1 ? 'lanzamiento' : 'lanzamientos'} · 👍 <b>${formatInteger(payload.totalVotes)}</b> votos · 💬 <b>${formatInteger(payload.totalComments)}</b> comentarios`
  const cta = `<a href="${buildUtmUrl(payload.weekUrlPath, campaign)}">Ver el ranking completo de la semana →</a>`
  return [podium, rest ? `\n<b>Top 10</b>\n${rest}` : '', `\n${stats}`, `\n👉 ${cta}`].filter(Boolean).join('\n')
}

/** Template for the Facto Hunt weekly recap (`hunt_weekly_recap`). */
export function renderHuntWeeklyRecapMessage(payload: HuntWeeklyRecapPayload): RenderResult {
  if (!payload || !payload.launchesCount || !payload.podium?.length) {
    return { text: '', valid: false, skipReason: 'Hunt week without launches' }
  }
  const header = `🏆 <b>Facto Hunt — Semana ${payload.isoWeek} (${escapeHtml(payload.weekStart)} → ${escapeHtml(payload.weekEnd)})</b>`
  return { text: `${header}\n\n${huntRecapBody(payload, 'hunt_weekly')}`, valid: true }
}

/**
 * Template for the smart (variable-period) digest. Reuses the classic daily digest body,
 * swaps the header for "En los últimos N días…", adds popular categories and, on Mondays,
 * prepends the Hunt weekly recap so both go out in a single message.
 */
export function renderSmartDigestMessage(payload: SmartDigestPayload): RenderResult {
  if (!payload || !payload.periodDays) return renderDailyDigestMessage(payload)
  const base = renderDailyDigestMessage(payload)
  if (!base.valid) return base
  const lines = base.text.split('\n')
  const ctaIndex = lines.findIndex(l => l.startsWith('👉 '))
  const body = lines.slice(1, ctaIndex >= 0 ? ctaIndex : undefined).join('\n').trim()
  const cta = ctaIndex >= 0 ? lines.slice(ctaIndex).join('\n') : ''
  const days = payload.periodDays
  const header = `🗓 <b>Resumen de Facto — ${escapeHtml(payload.dateStr)}</b>\n<i>En ${days === 1 ? 'el último día' : `los últimos ${days} días`}…</i>`
  const cats = payload.popularCategories?.length
    ? `\n• Categorías populares: ${payload.popularCategories.map(c => escapeHtml(c.name)).join(', ')}`
    : ''
  const hunt = payload.huntRecap
    ? `\n\n🏆 <b>Facto Hunt — Semana ${payload.huntRecap.isoWeek}</b>\n${huntRecapBody(payload.huntRecap, 'hunt_weekly')}`
    : ''
  return { text: `${header}\n\n${body}${cats}${hunt}\n\n${cta}`.trim(), valid: true }
}
