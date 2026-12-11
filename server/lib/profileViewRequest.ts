const AUTOMATED_USER_AGENT = /(?:bot|crawler|spider|slurp|facebookexternalhit|twitterbot|linkedinbot|whatsapp|telegrambot|discordbot|googleother|headlesschrome|lighthouse)/i

export function shouldCountProfileView(headers: Record<string, string | undefined>, seoOnly: boolean): boolean {
  if (seoOnly) return false

  const userAgent = headers['user-agent'] || ''
  const purpose = `${headers.purpose || ''} ${headers['sec-purpose'] || ''} ${headers['x-purpose'] || ''}`

  return !AUTOMATED_USER_AGENT.test(userAgent) && !/\b(?:prefetch|prerender|preview)\b/i.test(purpose)
}
