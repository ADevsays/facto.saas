export interface AccountRef { email: string; founderId: string | null }
export interface StartupFounderRef { founder_id?: string | null; founder_email?: string | null }

/** Fundador verificado de la startup: su correo coincide con `founder_email` o su perfil con `founder_id`. */
export function isStartupFounder(account: AccountRef | null, startup: StartupFounderRef | null | undefined) {
  if (!account || !startup) return false
  const owner = startup.founder_email?.trim().toLowerCase()
  if (owner && owner === account.email.trim().toLowerCase()) return true
  return !!account.founderId && !!startup.founder_id && startup.founder_id === account.founderId
}

/** Nombre público: el del perfil de founder si existe; si no, un alias neutro (nunca el correo). */
export function publicAuthorName(account: { displayName: string; founderName: string | null }) {
  return (account.founderName?.trim() || account.displayName).slice(0, 40)
}
