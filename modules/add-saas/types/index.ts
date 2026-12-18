export type PaymentProvider = 'stripe' | 'mercadopago' | 'whop' | 'conekta' | 'epayco' | 'polar' | 'dodo' | 'paddle' | 'revenuecat'

export interface ProviderValidationResult {
  valid: boolean
  mrr: number | null
  currency: string
  error?: 'invalid_key' | 'no_subscriptions' | 'api_error'
}

export interface PaymentProviderService {
  validate(apiKey: string): Promise<ProviderValidationResult>
  getMrr(apiKey: string): Promise<ProviderValidationResult>
  getHistory(apiKey: string): Promise<{
    subscriptions?: Array<{ created: number; status?: string; canceledAt: number | null; mrr: number }>
    charges?: Array<{ id?: string; amount: number; created: number }>
    mrrSnapshot?: number | null
    revenueTotal?: number | null
  }>
}

export interface SaasSubmission {
  source?: 'default' | 'hunt'
  hunt?: { tagline: string; longDescription?: string | null }
  putInHunt?: boolean
  id?: string
  name: string
  logoUrl?: string
  logoFileBase64?: string
  websiteUrl?: string
  founderName?: string
  founderEmail?: string
  startupType?: string
  categorySlugs: string[]
  countrySlug?: string
  providerSlug?: PaymentProvider
  providerKey?: string
  isIncognito: boolean
}

export interface SaasPublicProfile {
  id: string
  name: string | null
  slug?: string | null
  logoUrl: string | null
  websiteUrl: string | null
  founderName: string | null
  startupType: string | null
  category: string
  categories: { name: string; slug: string }[]
  country?: { name: string; slug: string; flag: string } | null
  provider: PaymentProvider | null
  isIncognito: boolean
  mrr: number | null
  currency: string
  publishedAt: string
}
