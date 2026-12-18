// Dominios sueltos tipo "ofertas.xyz" o "bit.ly/x". No cuenta "Node.js" ni "v2.0": exige un TLD de esta lista.
const BARE_DOMAIN = /\b[a-z0-9-]+(?:\.[a-z0-9-]+)*\.(?:com|net|org|io|co|dev|app|ai|xyz|me|info|biz|site|online|link|ly|gg|tv|fyi|shop|store|pro|tech|top|click|us|uk|es|mx|ar|pe|cl|br|ec|ve|uy|py|bo|ru|cn|in|de|fr|it|nl)\b/i
const URL_LIKE = /(?:[a-z][a-z0-9+.-]*:\/\/|www\.)\S/i

export type HuntTaglineProblem = 'length' | 'link'

/** true si la frase contiene una URL o un dominio: en Hunt y en Telegram se mostraría como enlace activo. */
export function huntTaglineHasLink(value: string): boolean {
  return URL_LIKE.test(value) || BARE_DOMAIN.test(value)
}

function cleanTagline(value: string) {
  return value.normalize('NFKC').replace(/\s+/g, ' ').trim()
}

/** Motivo por el que la frase no vale, o null si es válida (10–140 caracteres y sin enlaces). */
export function huntTaglineProblem(value: unknown): HuntTaglineProblem | null {
  if (typeof value !== 'string') return 'length'
  const tagline = cleanTagline(value)
  if (tagline.length < 10 || tagline.length > 140) return 'length'
  return huntTaglineHasLink(tagline) ? 'link' : null
}

/** Normaliza la frase de Hunt y devuelve null si no tiene entre 10 y 140 caracteres o si contiene enlaces. */
export function normalizeHuntTagline(value: unknown): string | null {
  if (huntTaglineProblem(value)) return null
  return cleanTagline(value as string)
}
