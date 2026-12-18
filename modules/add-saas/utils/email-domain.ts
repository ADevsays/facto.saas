import { domainToASCII } from 'node:url'

/** Proveedores de correo públicos: varios fundadores legítimos comparten dominio, así que no se limitan por dominio. */
export const PUBLIC_EMAIL_DOMAINS: ReadonlySet<string> = new Set([
  'gmail.com',
  'googlemail.com',
  'outlook.com',
  'hotmail.com',
  'live.com',
  'msn.com',
  'yahoo.com',
  'yahoo.es',
  'icloud.com',
  'me.com',
  'proton.me',
  'protonmail.com',
  'aol.com',
  'gmx.com',
  'zoho.com',
  'yandex.com',
  'mail.com',
  'hotmail.es',
  'outlook.es',
  'live.com.mx',
  'yahoo.com.mx',
  'hotmail.com.ar'
])

/**
 * Sufijos de dos niveles más comunes (sobre todo LATAM y países anglosajones). Con ellos se calcula el dominio
 * registrable sin depender de la Public Suffix List completa: acme.com.co -> acme.com.co, a.acme.com -> acme.com.
 */
const MULTI_LABEL_SUFFIXES: ReadonlySet<string> = new Set([
  'co.uk', 'org.uk', 'ac.uk', 'gov.uk', 'me.uk', 'ltd.uk', 'plc.uk', 'net.uk',
  'com.au', 'net.au', 'org.au', 'co.nz', 'org.nz',
  'com.mx', 'org.mx', 'gob.mx', 'net.mx', 'edu.mx',
  'com.co', 'net.co', 'org.co', 'gov.co', 'edu.co', 'nom.co',
  'com.ar', 'org.ar', 'net.ar', 'gob.ar',
  'com.br', 'net.br', 'org.br', 'gov.br',
  'com.pe', 'org.pe', 'net.pe', 'gob.pe', 'edu.pe',
  'com.ec', 'com.uy', 'com.py', 'com.bo', 'com.ve', 'com.gt', 'com.sv', 'com.hn', 'com.ni',
  'com.pa', 'com.do', 'com.cu', 'co.cr', 'com.pr',
  'com.es', 'org.es', 'nom.es', 'gob.es', 'edu.es',
  'co.jp', 'co.kr', 'co.in', 'co.za', 'co.il', 'co.id', 'co.ke', 'co.th',
  'com.cn', 'com.tw', 'com.hk', 'com.sg', 'com.my', 'com.tr', 'com.ph', 'com.ng', 'com.pk', 'com.vn', 'com.ua'
])

// Espacios de ancho cero, unión de palabras, BOM y guion blando: invisibles pero cambian la clave del dominio.
const INVISIBLE_CHARS = /[\u200B-\u200D\u2060\uFEFF\u00AD]/g
const DOMAIN_LABEL = /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/
const TLD_LABEL = /^(?:[a-z]{2,63}|xn--[a-z0-9-]{1,59})$/
// En la parte local no se aceptan espacios, comas, comillas ni separadores: evitan listas de destinatarios.
const LOCAL_PART = /^[a-z0-9!#$%&'*+/=?^_`{|}~.-]{1,64}$/i

/**
 * Forma canónica de un dominio: NFKC, sin invisibles ni puntos finales, en ASCII (punycode) y validado.
 * Devuelve '' si no es un dominio válido.
 */
export function normalizeEmailDomain(raw: string): string {
  const cleaned = raw.normalize('NFKC').replace(INVISIBLE_CHARS, '').trim().toLowerCase().replace(/\.+$/, '')
  if (!cleaned || cleaned.length > 253) return ''
  const ascii = domainToASCII(cleaned)
  if (!ascii || ascii.length > 253) return ''
  const labels = ascii.split('.')
  if (labels.length < 2) return ''
  if (!labels.every(label => DOMAIN_LABEL.test(label))) return ''
  if (!TLD_LABEL.test(labels[labels.length - 1])) return ''
  return ascii
}

/**
 * Valida y canoniza el correo del fundador. Exige exactamente una @, parte local sin espacios ni separadores
 * y dominio válido. Devuelve null si no es un correo aceptable.
 */
export function normalizeFounderEmail(raw: unknown): { email: string; domain: string } | null {
  if (typeof raw !== 'string') return null
  const value = raw.normalize('NFKC').replace(INVISIBLE_CHARS, '').trim()
  if (!value || value.length > 254) return null
  const parts = value.split('@')
  if (parts.length !== 2) return null
  const [local, rawDomain] = parts
  if (!LOCAL_PART.test(local) || local.startsWith('.') || local.endsWith('.') || local.includes('..')) return null
  const domain = normalizeEmailDomain(rawDomain)
  if (!domain) return null
  return { email: `${local.toLowerCase()}@${domain}`, domain }
}

/** Dominio del correo en forma canónica ('' si no hay @ o el dominio no es válido). */
export function emailDomain(email: string): string {
  const at = email.lastIndexOf('@')
  return at === -1 ? '' : normalizeEmailDomain(email.slice(at + 1))
}

/** Dominio registrable (eTLD+1): los subdominios cuentan y se vetan como su dominio principal. */
export function registrableDomain(domain: string): string {
  const labels = domain.split('.')
  if (labels.length <= 2) return domain
  const lastTwo = labels.slice(-2).join('.')
  return labels.slice(MULTI_LABEL_SUFFIXES.has(lastTwo) ? -3 : -2).join('.')
}

export function isPublicEmailDomain(domain: string): boolean {
  return PUBLIC_EMAIL_DOMAINS.has(domain)
}

/**
 * El dominio y sus padres sin dejar solo el TLD: a.b.vetado.fyi -> [a.b.vetado.fyi, b.vetado.fyi, vetado.fyi].
 * Sirve para bloquear subdominios consultando la lista con un único IN.
 */
export function domainWithParents(domain: string): string[] {
  const labels = domain.split('.')
  const out: string[] = []
  for (let i = 0; i < labels.length - 1; i++) out.push(labels.slice(i).join('.'))
  return out
}
