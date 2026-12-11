export function buildAdTargetUrl(raw: string) {
  const value = raw.trim()
  if (!value) return '#'
  const base = /^https?:\/\//i.test(value) ? value : `https://${value}`
  try {
    const url = new URL(base)
    url.searchParams.set('utm_source', 'facto')
    url.searchParams.set('utm_medium', 'ad')
    return url.toString()
  } catch {
    return base
  }
}
