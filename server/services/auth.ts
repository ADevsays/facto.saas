import crypto from 'node:crypto'
import { supabase } from '~/server/lib/supabase'

export const authService = {
  /** La contraseña la genera el servidor: el cliente nunca elige credenciales. */
  async createUser(email: string) {
    const { data, error } = await supabase.auth.admin.createUser({
      email,
      password: crypto.randomBytes(32).toString('base64url'),
      email_confirm: true
    })
    
    if (error || !data.user) {
      throw new Error(error?.message || 'Failed to create user')
    }
    
    return data.user
  },

  /**
   * Crea el usuario si no existe. Un usuario ya existente solo se devuelve si el llamador
   * aporta prueba de propiedad (`verifiedOwnership`, p. ej. una membresía de pago verificada por el webhook).
   */
  async getOrCreateUser(email: string, opts: { verifiedOwnership: boolean }) {
    try {
      return await this.createUser(email)
    } catch (err: any) {
      if (err.message?.toLowerCase().includes('already') || err.message?.toLowerCase().includes('exists')) {
        if (!opts.verifiedOwnership) {
          throw new Error('Ya existe una cuenta con este correo.')
        }
        const wanted = email.toLowerCase()
        const PER_PAGE = 1000
        for (let page = 1; page <= 100; page++) {
          const { data, error: listError } = await supabase.auth.admin.listUsers({ page, perPage: PER_PAGE })
          if (listError) throw listError
          const found = data?.users?.find(u => u.email?.toLowerCase() === wanted)
          if (found) return found
          if (!data?.users || data.users.length < PER_PAGE) break
        }
      }
      throw err
    }
  }
}
