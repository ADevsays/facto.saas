export function huntErrorMessage(error: any, messages: Record<string, string>) {
  const code = String(error?.data?.data?.code || error?.data?.code || '')
  const key: Record<string, string> = {
    rate_limited: 'error_rate_limited',
    entry_not_found: 'error_entry_not_found',
    owner_session_required: 'error_owner_session',
    owner_forbidden: 'error_owner_forbidden',
    startup_not_publishable: 'error_startup_not_publishable',
    media_limit_reached: 'error_media_limit',
    invalid_media: 'error_invalid_media',
    upload_expired: 'error_upload_expired',
    image_cannot_be_optimized: 'error_image_optimization',
    comment_depth_exceeded: 'error_comment_depth',
    comment_rejected: 'error_comment_rejected',
    account_required: 'error_account_required',
    invalid_rating: 'error_invalid_rating',
    long_description_rejected: 'error_long_description',
    hunt_migration_pending: 'error_migration_pending'
  }
  const translated = key[code] && messages[key[code]]
  return translated || messages.error_generic || messages.error || 'Something went wrong.'
}
