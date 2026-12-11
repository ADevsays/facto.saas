import type { HuntListItem } from '../types'

export interface HuntKnownVote { viewerVote: -1 | 0 | 1; score: number; upvotes: number; downvotes: number }

// Último voto confirmado por el servidor para cada entrada, compartido entre home y /hunt (useState).
// Así, al navegar entre las dos vistas sin recargar, ambas muestran el mismo estado.
export function useHuntViewerVotes() {
  const known = useState<Record<string, HuntKnownVote>>('hunt-viewer-votes', () => ({}))

  function remember(entryId: string, state: HuntKnownVote) {
    known.value = { ...known.value, [entryId]: { ...state } }
  }

  function applyViewerVotes(items: HuntListItem[]) {
    for (const item of items) {
      const state = known.value[item.entryId]
      if (state) Object.assign(item, state)
    }
  }

  return { known, remember, applyViewerVotes }
}
