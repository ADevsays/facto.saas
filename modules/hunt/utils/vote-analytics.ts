type VoteValue = -1 | 0 | 1

/** Resultado de un voto para analítica: retirado si queda en 0, cambiado si pasa de un voto a otro, o nuevo. */
export function voteResult(before: VoteValue, after: VoteValue): 'added' | 'switched' | 'removed' {
  if (after === 0) return 'removed'
  if (before !== 0 && after !== before) return 'switched'
  return 'added'
}

/** Motivo y estado HTTP de un fallo de voto. Tolera cualquier forma de error (null, string, objeto parcial). */
export function voteFailure(error: unknown): { reason: string; status: number | null } {
  const e = (error ?? null) as { statusCode?: unknown; status?: unknown; data?: { code?: unknown; data?: { code?: unknown } } } | null
  const code = e?.data?.data?.code || e?.data?.code
  const rawStatus = e?.statusCode ?? e?.status ?? null
  const status = typeof rawStatus === 'number' ? rawStatus : null
  const reason = typeof code === 'string' && code ? code : status === null ? 'network_error' : 'unknown'
  return { reason, status }
}
