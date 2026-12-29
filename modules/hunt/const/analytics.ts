// Eventos de PostHog del voto de Hunt. Solo se envían identificadores y resultados, nunca datos personales.
export const HUNT_VOTE_EVENTS = {
  promptViewed: 'hunt_vote_prompt_viewed',
  clicked: 'hunt_vote_clicked',
  changed: 'hunt_vote_changed',
  failed: 'hunt_vote_failed'
} as const

// Superficies donde aparece un botón de voto de Hunt.
export const HUNT_VOTE_SURFACES = ['home_latest', 'hunt_today', 'hunt_all', 'hunt_week', 'profile'] as const
export type HuntVoteSurface = (typeof HUNT_VOTE_SURFACES)[number]
