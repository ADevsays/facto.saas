// Término de búsqueda seguro para filtros PostgREST `.or()` / `ilike`.
// Quita los caracteres que separan o agrupan condiciones en la sintaxis de `.or()`
// y escapa los comodines de LIKE, para que el usuario no pueda inyectar filtros.
export const SEARCH_TERM_MAX_LENGTH = 100

export function sanitizeSearchTerm(value: unknown): string {
  if (typeof value !== 'string') return ''
  return value
    .slice(0, SEARCH_TERM_MAX_LENGTH)
    .replace(/[,()"\\]/g, ' ')
    .trim()
    .replace(/[%_]/g, match => `\\${match}`)
}
