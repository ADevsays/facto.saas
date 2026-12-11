export const AD_ANALYTICS_EVENTS = {
  bidModalOpened: 'ad_bid_modal_opened',
  auctionModalOpened: 'ad_auction_modal_opened',
  impression: 'ad_impression',
  click: 'ad_click',
  availableSlotClick: 'ad_available_slot_click',
  ctaClick: 'ad_cta_click',
  modalInteraction: 'ad_modal_interaction',
  modalClosed: 'ad_modal_closed',
  checkoutStarted: 'ad_checkout_started',
  checkoutFailed: 'ad_checkout_failed',
  setupCompleted: 'ad_setup_completed',
  freeModalOpened: 'ad_free_modal_opened',
  freeCheckoutStarted: 'ad_free_checkout_started',
  preferenceToggled: 'ad_preference_toggled'
} as const

export const AD_PLACEMENTS = [
  'band_left',
  'right_rail',
  'band_bottom',
  'hunt_featured',
  'auction_modal',
  'dashboard'
] as const
export type AdPlacement = (typeof AD_PLACEMENTS)[number]

export const AD_SLOT_STATES = ['occupied', 'available'] as const
export type AdSlotState = (typeof AD_SLOT_STATES)[number]

export const AD_MODAL_TYPES = ['bid', 'auction'] as const
export type AdModalType = (typeof AD_MODAL_TYPES)[number]

export const AD_MODAL_ELEMENTS = [
  'slot_row',
  'bid_input_focus',
  'bid_increment',
  'bid_decrement',
  'bid_reset_min',
  'bid_preset_x2',
  'bid_preset_x5',
  'checkout_button',
  'reclaim_button',
  'occupy_button',
  'close_button'
] as const
export type AdModalElement = (typeof AD_MODAL_ELEMENTS)[number]

export const AD_MODAL_CLOSE_METHODS = [
  'backdrop',
  'close_button',
  'escape',
  'route_change',
  'checkout',
  'to_bid_modal'
] as const
export type AdModalCloseMethod = (typeof AD_MODAL_CLOSE_METHODS)[number]

export const AD_MODAL_SOURCES = [
  'band_card',
  'featured',
  'auction_list',
  'cta',
  'url_action',
  'email',
  'dashboard'
] as const
export type AdModalSource = (typeof AD_MODAL_SOURCES)[number]
