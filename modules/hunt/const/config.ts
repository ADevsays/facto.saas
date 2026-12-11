export const HUNT_PERIODS = ['today', 'week', 'all'] as const
export const HUNT_PAGE_SIZE = 20
export const HUNT_MAX_PAGE_SIZE = 50

export function isHuntEnabled() {
  return process.env.HUNT_ENABLED === 'true'
}
