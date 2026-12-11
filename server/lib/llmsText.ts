import { groupByFacet, summarizeRows, type SeoSaasRow } from '~/server/lib/seoData'

// Generación en markdown de /llms.txt y /llms-full.txt. Solo usa filas reales de la BD
// (publicado, no incógnito); nada se escribe a mano por perfil.

const SITE = 'https://www.factosaas.com'
const TOP_LIMIT = 50

// Evita que nombres con corchetes o saltos de línea rompan los enlaces markdown.
function mdText(value: string | null | undefined): string {
  return String(value ?? '').replace(/[\[\]]/g, ' ').replace(/[\r\n]+/g, ' ').replace(/\s+/g, ' ').trim()
}

function usd(value: number): string {
  return `$${Math.round(value).toLocaleString('en-US')} USD`
}

function profileUrl(slug: string) {
  return `${SITE}/saas/${slug}`
}

function describeRow(row: SeoSaasRow): string {
  const categories = row.categories.map(c => mdText(c.name)).join(', ') || 'Software'
  const country = row.countries.length ? row.countries.map(c => mdText(c.name)).join(', ') : 'Global'
  const parts = [`category: ${categories}`, `country: ${country}`]
  if (row.mrr !== null) parts.push(`MRR: ${usd(row.mrr)} (verified)`)
  if (row.websiteUrl) parts.push(`website: ${mdText(row.websiteUrl)}`)
  return parts.join('; ')
}

export function buildLlmsTxt(rows: SeoSaasRow[]): string {
  const summary = summarizeRows(rows)
  const categories = [...groupByFacet(rows, 'categories').values()].sort((a, b) => b.rows.length - a.rows.length || a.name.localeCompare(b.name))
  const countries = [...groupByFacet(rows, 'countries').values()].sort((a, b) => b.rows.length - a.rows.length || a.name.localeCompare(b.name))
  const top = summary.items.slice(0, TOP_LIMIT)
  const bySlug = new Map(rows.map(r => [r.slug, r]))

  const lines: string[] = []
  lines.push('# Facto')
  lines.push('')
  lines.push('> Facto is a verified directory and ranking of SaaS startups, with public MRR and revenue information, country and category discovery, and comparison pages for founders, buyers and investors.')
  lines.push('')
  lines.push(`Facto lists ${summary.count} published SaaS profiles that are not marked as incognito. ${summary.verifiedCount} of them currently show a verified MRR above zero. Revenue and MRR are only shown when a founder has connected a supported payment provider.`)
  lines.push('')
  lines.push(`How MRR is verified and displayed: ${SITE}/metodologia`)
  lines.push(`Full profile list: ${SITE}/llms-full.txt`)
  lines.push('')
  lines.push('## Categories')
  lines.push('')
  for (const c of categories) {
    lines.push(`- [${mdText(c.name)}](${SITE}/saas/categoria/${c.slug}): ${c.rows.length} SaaS listed`)
  }
  lines.push('')
  lines.push('## Countries')
  lines.push('')
  for (const c of countries) {
    lines.push(`- [${mdText(c.name)}](${SITE}/saas/pais/${c.slug}): ${c.rows.length} SaaS listed`)
  }
  lines.push('')
  lines.push(`## Top ${top.length} SaaS by verified MRR`)
  lines.push('')
  lines.push('Verified MRR is listed first. Profiles without a verified MRR above zero are listed after them, ordered by publication date, without an MRR figure.')
  lines.push('')
  for (const item of top) {
    const row = bySlug.get(item.slug)
    if (!row) continue
    lines.push(`- [${mdText(item.name)}](${profileUrl(item.slug)}): ${describeRow(row)}`)
  }
  lines.push('')
  return lines.join('\n')
}

export function buildLlmsFullTxt(rows: SeoSaasRow[]): string {
  const lines: string[] = []
  lines.push('# Facto: all published SaaS profiles')
  lines.push('')
  lines.push(`> Full list of the ${rows.length} published SaaS profiles on Facto that are not marked as incognito, generated from the live database. Summary: ${SITE}/llms.txt`)
  lines.push('')
  lines.push('MRR is only shown when it is above zero. Methodology: ' + `${SITE}/metodologia`)
  lines.push('')
  for (const row of rows) {
    lines.push(`## ${mdText(row.name) || row.slug}`)
    lines.push('')
    lines.push(`- Profile: ${profileUrl(row.slug ?? '')}`)
    lines.push(`- Categories: ${row.categories.map(c => mdText(c.name)).join(', ') || 'Software'}`)
    lines.push(`- Country: ${row.countries.length ? row.countries.map(c => mdText(c.name)).join(', ') : 'Global'}`)
    if (row.mrr !== null) lines.push(`- MRR (verified): ${usd(row.mrr)}`)
    if (row.websiteUrl) lines.push(`- Website: ${mdText(row.websiteUrl)}`)
    if (row.publishedAt) lines.push(`- Published: ${row.publishedAt.slice(0, 10)}`)
    lines.push('')
  }
  return lines.join('\n')
}
