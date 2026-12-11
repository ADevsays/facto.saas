export const NOTIFIER_CONFIG = {
  // Telegram Bot API base
  telegramApiBase: 'https://api.telegram.org',

  // Timezone and scheduling defaults
  defaultTimezone: process.env.NOTIFIER_TIMEZONE || 'America/Bogota',
  digestHour: Number(process.env.DIGEST_HOUR || 18),

  // Message formatting limits
  maxMessageLength: 4096,
  maxStartupsPerBatch: 5,

  // Milestone thresholds
  countryRecordMarginPercent: 0.05, // +5% minimum over historical record
  minCountryRevenueForRecord: 500,  // minimum USD to trigger country milestone

  // Ranking moves
  rankingMoveCycleMaxItems: 5,
  rankingMoveMinRankToWatch: 10,

  // Anti-spam limits
  // Pending events older than this (since scheduledFor) are skipped instead of sent
  maxPendingAgeHours: Number(process.env.NOTIFIER_MAX_PENDING_AGE_HOURS || 24),

  maxDailyMilestones: Number(process.env.NOTIFIER_MAX_DAILY_MILESTONES || 8),
  silenceHours: {
    start: 23, // 11 PM
    end: 7     // 7 AM
  },

  // Opportunities Engine
  opportunity: {
    minScore: 50,
    exceptionalScore: 85,
    maxPerDigest: 5,
    cooldownDays: 14,
    significantMrrJumpPercent: 30
  },

  // Ad slot auction FOMO notifications (ad_slot_taken)
  // - Up to `maxSinglePerHour` individual messages per rolling hour; from the next one on,
  //   the rest of the hour is grouped into one summary message sent at the end of the hour.
  // - `cooldownMinutes` minimum gap between two individual messages; a purchase inside the
  //   cooldown is deferred (scheduledFor) and delivered by the outbox cycle.
  adSlot: {
    maxSinglePerHour: Number(process.env.NOTIFIER_AD_SLOT_MAX_PER_HOUR || 3),
    cooldownMinutes: Number(process.env.NOTIFIER_AD_SLOT_COOLDOWN_MINUTES || 10),
    groupWindowMinutes: 60,
    ctaPath: '/?action=buy_ad',
    utmCampaign: 'ad_slot_taken'
  },

  // Network & Rate Limits
  rateLimitDelayMs: 1000,
  maxRetryAttempts: 3,
  retryInitialDelayMs: 2000,
  lockTtlSeconds: 120,

  // App URLs & UTM
  baseSiteUrl: process.env.NUXT_PUBLIC_SITE_URL || 'https://www.factosaas.com',
  utmMedium: 'channel',
  utmSource: 'telegram',
  financialDisclaimer: 'Información de la plataforma, no es asesoría financiera.',

  // Facto Hunt (notificaciones reactivas)
  huntVotesThresholds: [10, 25, 50, 100, 250],
  huntLaunchGroupThreshold: 3,      // más de 3 lanzamientos por ventana => agrupar
  huntLaunchGroupWindowMinutes: 60
} as const

/** Smart digest scheduler: novelty weights and send rules. */
export const DIGEST_SCHEDULER_CONFIG = {
  weights: {
    newStartup: 10,
    huntLaunch: 8,
    top10Change: 6,
    countryRecord: 8,
    globalRevenueJump: 10,
    visitsRecord: 6,
    voteMilestone: 4
  },
  globalRevenueJumpRatio: 0.05,
  scoreThreshold: 40,
  minDaysBetween: 2,
  forceAfterDays: 7,
  popularCategoriesLimit: 3,
  huntWeekCampaign: 'hunt_weekly',
  voteMilestoneEventTypes: ['hunt_votes_milestone'],
} as const
