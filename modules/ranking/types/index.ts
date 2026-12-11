export type PaymentProvider = 'stripe' | 'mercadopago' | 'whop' | 'conekta' | 'epayco' | 'polar' | 'dodo' | 'paddle' | 'revenuecat'
export type SortOption = 'mrr' | 'latest' | 'views'

export interface SaasListItem {
  id: string
  name: string | null
  slug?: string | null
  logoUrl: string | null
  websiteUrl: string | null
  founderName: string | null
  founderAvatarUrl?: string | null
  description?: string | null
  isIncognito: boolean
  mrr: number | null
  revenue?: string | null
  currency: string
  category: string
  categorySlug: string
  categories: { name: string; slug: string }[]
  country?: { name: string; slug: string; flag: string; iso_code?: string } | null
  provider: PaymentProvider | null
  views: number
  publishedAt: string
}

export interface SaasListState {
  items: SaasListItem[]
  loading: boolean
  error: string | null
  rankingLoaded: number
  rankingExhausted: boolean
  // Cursor de /ranking: fase y offset de BD dentro de esa fase (lo fija el servidor).
  rankingPhase: 'revenue' | 'views'
  rankingNextOffset: number
}

export interface ListQueryParams {
  sort?: SortOption
  category?: string
  country?: string
  countries?: string[]
  provider?: PaymentProvider
  q?: string
  limit?: number
  offset?: number
  excludeIncognito?: boolean
  onlyWithRevenue?: boolean
}

export interface CountryLeaderboardItem {
  name: string
  slug: string
  flag: string
  isoCode: string
  totalRevenue: number
  startupsCount: number
}

export interface CountryStartupItem {
  name: string
  slug: string
  logoUrl: string | null
  websiteUrl: string | null
  revenue: number | null
  hasProvider: boolean
}

export interface CountryStartupPage {
  items: CountryStartupItem[]
  hasMore: boolean
}
