export interface HuntVoteState { viewerVote: -1 | 0 | 1; score: number; upvotes: number; downvotes: number }

/** Predice localmente el resultado de hunt_cast_vote: repetir el voto lo retira, el opuesto lo cambia. */
export function predictVote(state: HuntVoteState, value: 1 | -1): HuntVoteState {
  const next = state.viewerVote === value ? 0 : value
  const upvotes = state.upvotes - (state.viewerVote === 1 ? 1 : 0) + (next === 1 ? 1 : 0)
  const downvotes = state.downvotes - (state.viewerVote === -1 ? 1 : 0) + (next === -1 ? 1 : 0)
  return { viewerVote: next, upvotes, downvotes, score: upvotes - downvotes }
}
