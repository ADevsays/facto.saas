import type { HuntListItem, HuntVoteValue } from '../types'
import { HUNT_VOTE_EVENTS, type HuntVoteSurface } from '../const/analytics'
import { predictVote } from '../utils/vote-delta'
import { getHuntDeviceFingerprint } from '../utils/device-fingerprint'
import { voteFailure, voteResult } from '../utils/vote-analytics'
import { useHuntViewerVotes } from './useHuntViewerVotes'

export function isHuntAlreadyVoted(failure: unknown) {
  const e = failure as { data?: { code?: string; data?: { code?: string } } } | null
  return (e?.data?.data?.code || e?.data?.code) === 'already_voted'
}

type HuntVoteTarget = Pick<HuntListItem, 'entryId' | 'viewerVote' | 'score' | 'upvotes' | 'downvotes'>

// Superficie: home_latest, hunt_today, hunt_all, hunt_week o profile. Se usa en cada evento de analítica.
export function useHuntVote(surface: HuntVoteSurface) {
  const pending = ref<string | null>(null)
  const { $posthog } = useNuxtApp()
  const { remember } = useHuntViewerVotes()
  // La analítica nunca debe romper el voto: cualquier fallo al capturar se ignora.
  function track(event: string, properties: Record<string, unknown>) {
    try {
      $posthog?.capture(event, properties)
    } catch {
      // Sin analítica el voto sigue funcionando.
    }
  }
  async function vote(item: HuntVoteTarget, value: HuntVoteValue) {
    if (pending.value) return
    pending.value = item.entryId
    const startedAt = Date.now()
    const before = item.viewerVote
    track(HUNT_VOTE_EVENTS.clicked, { entry_id: item.entryId, value, surface, vote_before: before })
    const previous = { viewerVote: item.viewerVote, score: item.score, upvotes: item.upvotes, downvotes: item.downvotes }
    Object.assign(item, predictVote(previous, value))
    try {
      // Si el servidor responde already_voted (409), el catch revierte el voto optimista y el error sube al llamador.
      const device = await getHuntDeviceFingerprint()
      const result = await $fetch<{ viewerVote: -1 | 0 | 1; score: number; upvotes: number; downvotes: number }>(`/api/hunt/entries/${item.entryId}/vote`, { method: 'PUT', body: { value, device } })
      item.viewerVote = result.viewerVote
      item.score = result.score
      item.upvotes = result.upvotes
      item.downvotes = result.downvotes
      // Estado confirmado: home y /hunt lo aplican al mostrarse (ver useHuntViewerVotes).
      remember(item.entryId, { viewerVote: result.viewerVote, score: result.score, upvotes: result.upvotes, downvotes: result.downvotes })
      track(HUNT_VOTE_EVENTS.changed, { entry_id: item.entryId, value, surface, result: voteResult(before, result.viewerVote), duration_ms: Math.round(Date.now() - startedAt) })
    } catch (error) {
      Object.assign(item, previous)
      const failure = voteFailure(error)
      track(HUNT_VOTE_EVENTS.failed, { entry_id: item.entryId, value, surface, reason: failure.reason, status: failure.status, duration_ms: Math.round(Date.now() - startedAt) })
      throw error
    } finally {
      pending.value = null
    }
  }
  return { pending, vote }
}
