import { supabase } from '~/server/lib/supabase'
import type { WhopMembership } from '~/modules/ads/types'
import { buildMembershipRecord, MEMBERSHIP_CONFLICT_KEY } from '~/modules/ads/server/services/whopPayment'

export const whopService = {
  async activateMembership(user: { id: string, email: string }, membershipId: string, customId?: string, slot?: number | null, paidPrice?: number | null) {
    const record = buildMembershipRecord({
      customId,
      whopUserId: user.id,
      membershipId,
      email: user.email,
      slot: slot ?? null,
      paidPrice: paidPrice ?? null
    })
    // Una fila por token/pago: un reenvío del mismo token no hace nada y cada compra nueva crea su fila.
    return supabase.from('whop_memberships').upsert(record, { onConflict: MEMBERSHIP_CONFLICT_KEY, ignoreDuplicates: true })
  },

  /** Ids de pago/membresía con anuncios ligados a una membresía cancelada o a un usuario. */
  async getWhopMembershipIdsForCancel(membershipId?: string, userId?: string): Promise<string[]> {
    const safe = /^[A-Za-z0-9_-]+$/
    const ids = new Set<string>()
    const filters: string[] = []
    if (membershipId && safe.test(membershipId)) {
      ids.add(membershipId)
      filters.push(`whop_membership_id.eq.${membershipId}`)
    }
    if (userId && safe.test(userId)) filters.push(`whop_user_id.eq.${userId}`)
    if (!filters.length) return [...ids]

    const { data, error } = await supabase
      .from('whop_memberships')
      .select('whop_membership_id')
      .or(filters.join(','))
    if (error) throw new Error('getWhopMembershipIdsForCancel failed: ' + error.message)
    for (const row of data || []) {
      if (row.whop_membership_id) ids.add(String(row.whop_membership_id))
    }
    return [...ids]
  },

  /** Reembolso/contracargo: el token de ese pago deja de servir para configurar un anuncio. */
  async markMembershipsInactiveByWhopIds(whopIds: string[]) {
    const ids = whopIds.filter(Boolean)
    if (ids.length === 0) return { data: null, error: null }
    return supabase
      .from('whop_memberships')
      .update({ status: 'inactive' })
      .in('whop_membership_id', ids)
  },

  async deactivateMembership(userId: string) {
    return supabase
      .from('whop_memberships')
      .update({ status: 'inactive' })
      .eq('whop_user_id', userId)
  },

  async getMembershipById(id: string): Promise<WhopMembership | null> {
    const { data, error } = await supabase
      .from('whop_memberships')
      .select('*')
      .eq('id', id)
      .single()

    if (error || !data) return null
    return data as WhopMembership
  },

  async getActiveUnusedMembershipById(id: string): Promise<WhopMembership | null> {
    const { data, error } = await supabase
      .from('whop_memberships')
      .select('*')
      .eq('id', id)
      .eq('status', 'active')
      .eq('used', false)
      .single()
      
    if (error || !data) return null
    return data as WhopMembership
  },

  async getActiveUnusedMembershipByEmail(email: string): Promise<WhopMembership | null> {
    const { data, error } = await supabase
      .from('whop_memberships')
      .select('*')
      .eq('email', email)
      .eq('status', 'active')
      .eq('used', false)
      .order('created_at', { ascending: false })
      .limit(1)
      .single()
      
    if (error || !data) return null
    return data as WhopMembership
  },

  /** Revierte el consumo de un token si la creación del anuncio falla. */
  async unmarkMembershipAsUsed(id: string): Promise<boolean> {
    const { data, error } = await supabase
      .from('whop_memberships')
      .update({ used: false })
      .eq('id', id)
      .eq('used', true)
      .select('id')

    if (error || !data || data.length === 0) {
      console.error('[Whop] No se pudo revertir el token', id, error?.message)
      return false
    }
    return true
  },

  async markMembershipAsUsed(id: string): Promise<boolean> {
    const { data, error } = await supabase
      .from('whop_memberships')
      .update({ used: true })
      .eq('id', id)
      .eq('used', false)
      .select('id')

    if (error || !data || data.length === 0) {
      return false
    }
    return true
  }
}
