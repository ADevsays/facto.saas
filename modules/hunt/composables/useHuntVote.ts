import type { HuntListItem, HuntVoteValue } from '../types'
import { predictVote } from '../utils/vote-delta'
import { getHuntDeviceFingerprint } from '../utils/device-fingerprint'
import { useHuntViewerVotes } from './useHuntViewerVotes'

export function isHuntAlreadyVoted(failure: unknown) {
  const e = failure as { data?: { code?: string; data?: { code?: string } } } | null
  return (e?.data?.data?.code || e?.data?.code) === 'already_voted'
}

export function useHuntVote() {
  const pending = ref<string | null>(null)
  const { $posthog } = useNuxtApp()
  const { remember } = useHuntViewerVotes()
  async function vote(item: HuntListItem, value: HuntVoteValue) {
    if (pending.value) return
    pending.value = item.entryId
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
      $posthog?.capture('hunt_vote_changed', { entry_id: item.entryId, value })
    } catch (error) {
      Object.assign(item, previous)
      throw error
    } finally {
      pending.value = null
    }
  }
  return { pending, vote }
}
