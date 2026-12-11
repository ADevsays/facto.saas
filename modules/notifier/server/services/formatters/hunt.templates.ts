import { escapeHtml, formatInteger, buildUtmUrl } from './html.formatter'
import type { HuntLaunchPayload, HuntLaunchBatchPayload, HuntVotesMilestonePayload } from '../../../types'

export interface HuntRenderResult {
  text: string
  valid: boolean
  skipReason?: string
}

/** Enlace para votar en /hunt (con UTM). */
export function buildHuntVoteUrl(campaign: string, slug?: string): string {
  return buildUtmUrl(slug ? `/hunt?entry=${encodeURIComponent(slug)}` : '/hunt', campaign)
}

/** URL de la imagen OG dinámica (nuxt-og-image) de la ficha pública /saas/[slug]. */
export function buildSaasOgImageUrl(slug: string): string {
  const url = buildUtmUrl(`/__og-image__/image/saas/${encodeURIComponent(slug)}/og.png`, 'og')
  return url.split('?')[0]
}

/**
 * URL pública de la OG de Facto Hunt (island `HuntLaunch`, página técnica `/hunt/og/[slug]`).
 * `?v=<votos>` rompe la caché por URL de Telegram para que la imagen muestre los votos actuales.
 */
export function buildHuntOgImageUrl(slug: string, votes?: number | null): string {
  const n = Number(votes)
  const v = Number.isFinite(n) && n > 0 ? Math.floor(n) : 0
  const base = buildUtmUrl(`/__og-image__/image/hunt/og/${encodeURIComponent(slug)}/og.png`, 'og').split('?')[0]
  return `${base}?v=${v}`
}

/** Lanzamiento individual de Facto Hunt (pensado como caption de foto, <= 1024 chars). */
export function renderHuntLaunchMessage(payload: HuntLaunchPayload): HuntRenderResult {
  if (!payload?.name || !payload.slug) {
    return { text: '', valid: false, skipReason: 'Hunt launch missing name or slug' }
  }
  const name = escapeHtml(payload.name)
  const tagline = payload.tagline ? `\n<i>${escapeHtml(payload.tagline)}</i>` : ''
  const category = `\n\n🏷️ Categoría: ${escapeHtml(payload.category || 'Software')}`
  const voteUrl = buildHuntVoteUrl('hunt_launch', payload.slug)
  const text = `🚀 <b>Nuevo lanzamiento en Facto Hunt</b>\n\n<b>${name}</b>${tagline}${category}\n\n👉 <a href="${voteUrl}">Vota por ${name} en Facto Hunt →</a>`
  return { text, valid: true }
}

/** Varios lanzamientos agrupados en un único mensaje. */
export function renderHuntLaunchBatchMessage(payload: HuntLaunchBatchPayload): HuntRenderResult {
  const launches = (payload?.launches || []).filter(l => l?.name && l.slug)
  if (!launches.length) {
    return { text: '', valid: false, skipReason: 'Hunt launch batch is empty' }
  }
  const lines = launches.map((l) => {
    const tagline = l.tagline ? ` — ${escapeHtml(l.tagline)}` : ''
    return `• <b>${escapeHtml(l.name)}</b>${tagline} <i>(${escapeHtml(l.category || 'Software')})</i>`
  })
  const voteUrl = buildHuntVoteUrl('hunt_launch_batch')
  const text = `🚀 <b>${launches.length} nuevos lanzamientos en Facto Hunt</b>\n\n${lines.join('\n')}\n\n👉 <a href="${voteUrl}">Descúbrelos y vota en Facto Hunt →</a>`
  return { text, valid: true }
}

/** Hito de votos de un lanzamiento de Hunt. */
export function renderHuntVotesMilestoneMessage(payload: HuntVotesMilestonePayload): HuntRenderResult {
  if (!payload?.name || !payload.slug || !payload.threshold) {
    return { text: '', valid: false, skipReason: 'Hunt votes milestone missing name, slug or threshold' }
  }
  const name = escapeHtml(payload.name)
  const position = payload.position ? `\n🏆 Posición del día: <b>#${payload.position}</b>` : ''
  const voteUrl = buildHuntVoteUrl('hunt_votes_milestone', payload.slug)
  const text = `🔥 <b>${name}</b> supera los <b>${formatInteger(payload.threshold)} votos</b> en Facto Hunt\n\n👍 Votos: <b>${formatInteger(payload.votes)}</b>${position}\n\n👉 <a href="${voteUrl}">Suma tu voto →</a>`
  return { text, valid: true }
}
