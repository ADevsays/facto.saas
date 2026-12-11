import { supabase } from '~/server/lib/supabase'
import type { Ad, AdSlot } from '../../types'
import { sendOutbidNotification } from './adEmail'
import { AD_SLOT_COUNT, getAdSlotBasePrice, getAdSlotMinBid, getAdSlotNextPrice } from '../../const/slots'

let lastActiveAdsWarningAt = 0
let lastKnownActiveAds: Ad[] | null = null

function warnActiveAdsUnavailable(reason: string) {
  const now = Date.now()
  if (now - lastActiveAdsWarningAt < 60_000) return
  lastActiveAdsWarningAt = now
  console.warn('[AdsService] Active ads unavailable:', reason)
}

/** Quita cualquier bloque <!--meta...--> (con o sin cierre) de un texto: nunca debe controlar puesto, precio ni correo. */
export function stripMetaTags(text: string): string {
  return String(text || '')
    .replace(/<!--\s*meta[\s\S]*?-->/gi, '')
    .replace(/<!--\s*meta[\s\S]*$/i, '')
    .trim()
}

/** La puja no cubre el mínimo actual del puesto (alguien pujó más mientras tanto). */
export class AdSlotBelowMinBidError extends Error {
  minBid: number
  constructor(minBid: number) {
    super(`El puesto acaba de recibir una puja más alta. El mínimo actual es $${minBid}.`)
    this.name = 'AdSlotBelowMinBidError'
    this.minBid = minBid
  }
}

function parseAdRecord(raw: any): Ad {
  const ad: Ad = {
    id: raw.id,
    name: raw.name,
    description: raw.description || '',
    url: raw.url,
    image_url: raw.image_url || '',
    is_active: raw.is_active,
    created_at: raw.created_at,
    user_id: raw.user_id,
    whop_membership_id: raw.whop_membership_id,
    position: raw.position !== undefined && raw.position !== null ? Number(raw.position) : undefined,
    price: raw.price !== undefined && raw.price !== null ? Number(raw.price) : undefined,
    email: raw.email,
    is_affiliate: raw.is_affiliate
  }

  // Solo filas legacy sin columna position: el bloque meta de la descripción es la única fuente.
  // Las filas con columnas nativas ignoran cualquier meta incrustado.
  if (ad.position === undefined || ad.position === null) {
    const metaMatch = ad.description?.match(/<!--meta:(\{[\s\S]*?\})-->/)
    if (metaMatch) {
      try {
        const meta = JSON.parse(metaMatch[1])
        const pos = Number(meta.position)
        if (Number.isInteger(pos) && pos >= 1 && pos <= AD_SLOT_COUNT) ad.position = pos
        const price = Number(meta.price)
        if (Number.isFinite(price) && price > 0) ad.price = price
        if (typeof meta.email === 'string') ad.email = meta.email
        if (meta.is_affiliate !== undefined) ad.is_affiliate = meta.is_affiliate
      } catch (_) {}
    }
  }

  // Quita todo bloque meta de la descripción pública
  ad.description = stripMetaTags(ad.description)

  return ad
}

export const adsService = {
  async getActiveAds(): Promise<Ad[]> {
    const controller = new AbortController()
    const timeout = setTimeout(() => controller.abort(), 3500)

    try {
      const { data, error } = await supabase
        .from('ads')
        .select('*')
        .eq('is_active', true)
        .order('created_at', { ascending: true })
        .abortSignal(controller.signal)

      if (error) {
        warnActiveAdsUnavailable(error.code || 'request_failed')
        return lastKnownActiveAds ?? []
      }

      const list = (data || []).map(parseAdRecord).sort((a, b) => (a.position || 99) - (b.position || 99))
      lastKnownActiveAds = list
      return list
    } catch (err) {
      const reason = err instanceof Error && err.name === 'AbortError' ? 'timeout' : 'request_failed'
      warnActiveAdsUnavailable(reason)
      return lastKnownActiveAds ?? []
    } finally {
      clearTimeout(timeout)
    }
  },

  async getAuctionSlots(): Promise<AdSlot[]> {
    const activeAds = await this.getActiveAds()
    const adsByPosition = new Map<number, Ad>()

    for (const ad of activeAds) {
      const pos = Number(ad.position)
      if (pos >= 1 && pos <= AD_SLOT_COUNT) {
        adsByPosition.set(pos, ad)
      }
    }

    const slots: AdSlot[] = []
    for (let pos = 1; pos <= AD_SLOT_COUNT; pos++) {
      const ad = adsByPosition.get(pos) || null
      const basePrice = getAdSlotBasePrice(pos)
      if (ad) {
        const currentPrice = Number(ad.price) > 0 ? Number(ad.price) : basePrice
        slots.push({
          position: pos,
          ad,
          currentPrice,
          nextPrice: getAdSlotNextPrice(pos, currentPrice),
          isAvailable: false
        })
      } else {
        slots.push({
          position: pos,
          ad: null,
          currentPrice: basePrice,
          nextPrice: basePrice,
          isAvailable: true
        })
      }
    }

    return slots
  },

  async deactivateAdByMembershipId(membershipIds: string | string[]) {
    const ids = (Array.isArray(membershipIds) ? membershipIds : [membershipIds]).filter(Boolean)
    if (ids.length === 0) return { data: null, error: null }
    return supabase
      .from('ads')
      .update({ is_active: false })
      .in('whop_membership_id', ids)
  },

  async claimSlot(adData: {
    position: number
    name: string
    description?: string
    url: string
    image_url?: string
    price: number
    email?: string
    user_id?: string
    whop_membership_id?: string
    is_affiliate?: boolean
    /** Si es true, rechaza con AdSlotBelowMinBidError cuando el precio no cubre el mínimo del puesto ocupado. */
    enforceMinBid?: boolean
  }): Promise<Ad> {
    const slotNumber = Math.max(1, Math.min(AD_SLOT_COUNT, Math.floor(adData.position)))

    // 1. Solo se desplaza el anuncio vigente si la puja cubre el mínimo actual del puesto
    const activeAds = await this.getActiveAds()
    const prevAds = activeAds.filter(a => a.position === slotNumber)
    if (adData.enforceMinBid && prevAds.length > 0) {
      const minBid = getAdSlotMinBid(slotNumber, { isAvailable: false, currentPrice: Number(prevAds[0].price) || 0 })
      if (adData.price < minBid) throw new AdSlotBelowMinBidError(minBid)
    }

    // 1b. Desactivar el anuncio vigente SOLO si sigue activo (UPDATE condicional): si otra compra
    // lo desplazó a la vez, esta pierde la carrera y no se crean dos anuncios en el mismo puesto.
    const displaced: Ad[] = []
    for (const prevAd of prevAds) {
      const { data: changed, error: deactivateErr } = await supabase
        .from('ads')
        .update({ is_active: false })
        .eq('id', prevAd.id)
        .eq('is_active', true)
        .select('id')
      if (deactivateErr) throw new Error('Error desplazando el anuncio vigente: ' + deactivateErr.message)
      if (!changed || changed.length === 0) {
        if (adData.enforceMinBid) throw new AdSlotBelowMinBidError(getAdSlotMinBid(slotNumber, { isAvailable: false, currentPrice: Number(prevAd.price) || 0 }))
        continue
      }
      displaced.push(prevAd)
    }

    // Si la inserción falla, se reactiva lo desplazado: nadie pierde su puesto sin que otro lo ocupe.
    const restoreDisplaced = async () => {
      for (const prevAd of displaced) {
        await supabase.from('ads').update({ is_active: true }).eq('id', prevAd.id)
      }
    }
    // El aviso de "te superaron" sale solo después de crear el anuncio nuevo.
    const notifyDisplaced = () => {
      for (const prevAd of displaced) {
        if (!prevAd.email) continue
        sendOutbidNotification({
          to: prevAd.email,
          slot: slotNumber,
          oldPrice: prevAd.price || 1,
          newPrice: adData.price,
          adName: prevAd.name || 'tu anuncio'
        }).catch(e => console.error('[AdsService] Outbid notification error:', e))
      }
    }

    // 2. Format description with embedded metadata tag for backward compatibility
    const metaTag = `<!--meta:${JSON.stringify({
      position: slotNumber,
      price: adData.price,
      email: adData.email || '',
      is_affiliate: !!adData.is_affiliate
    })}-->`

    const cleanDescription = stripMetaTags(adData.description || '')
    const descriptionWithMeta = cleanDescription ? `${cleanDescription} ${metaTag}` : metaTag

    // 3. Try to insert new ad with native columns first
    const payload: Record<string, any> = {
      name: adData.name,
      description: descriptionWithMeta,
      url: adData.url,
      image_url: adData.image_url || '',
      position: slotNumber,
      price: adData.price,
      is_active: true
    }

    if (adData.email) payload.email = adData.email
    if (adData.user_id) payload.user_id = adData.user_id
    if (adData.whop_membership_id) payload.whop_membership_id = adData.whop_membership_id
    if (adData.is_affiliate !== undefined) payload.is_affiliate = adData.is_affiliate

    const { data, error } = await supabase
      .from('ads')
      .insert(payload)
      .select()
      .single()

    if (error) {
      // Fallback if schema columns are not yet applied in Supabase
      if (error.message?.includes('column')) {
        console.warn('[AdsService] Schema columns missing in DB, inserting base columns with metadata tag:', error.message)
        const fallbackPayload: Record<string, any> = {
          name: adData.name,
          description: descriptionWithMeta,
          url: adData.url,
          image_url: adData.image_url || '',
          is_active: true
        }
        if (adData.user_id) fallbackPayload.user_id = adData.user_id
        if (adData.whop_membership_id) fallbackPayload.whop_membership_id = adData.whop_membership_id

        const { data: fallbackData, error: fallbackError } = await supabase
          .from('ads')
          .insert(fallbackPayload)
          .select()
          .single()

        if (fallbackError) {
          await restoreDisplaced()
          throw new Error('Error creating ad: ' + fallbackError.message)
        }
        notifyDisplaced()
        return parseAdRecord(fallbackData)
      }
      await restoreDisplaced()
      // 23505: el índice único de puesto activo frenó una compra simultánea
      if ((error as any).code === '23505') {
        throw new AdSlotBelowMinBidError(getAdSlotMinBid(slotNumber, { isAvailable: false, currentPrice: adData.price }))
      }
      throw new Error('Error creating ad: ' + error.message)
    }

    notifyDisplaced()
    return parseAdRecord(data)
  },

  async createAd(adData: {
    name: string
    description: string
    url: string
    image_url: string
    user_id: string
    whop_membership_id: string
    position?: number
    price?: number
    email?: string
  }) {
    return this.claimSlot({
      position: adData.position || 1,
      name: adData.name,
      description: adData.description,
      url: adData.url,
      image_url: adData.image_url,
      price: adData.price || 1,
      user_id: adData.user_id,
      whop_membership_id: adData.whop_membership_id,
      email: adData.email
    })
  }
}
