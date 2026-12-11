import { defineEventHandler, setCookie } from 'h3'
import { randomBytes } from 'node:crypto'

export default defineEventHandler((event) => {
  const config = useRuntimeConfig(event)
  
  if (!config.mpClientId) {
    throw createError({
      statusCode: 500,
      message: 'Mercado Pago Client ID is not configured'
    })
  }

  const baseUrl = 'https://auth.mercadopago.com/authorization'
  const params = new URLSearchParams({
    client_id: config.mpClientId,
    response_type: 'code',
    scope: 'read',
    redirect_uri: config.mpRedirectUri
  })

  // state anti-CSRF: se guarda en cookie httpOnly y el callback lo compara.
  const state = randomBytes(16).toString('hex')
  setCookie(event, 'mp_oauth_state', state, {
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production',
    sameSite: 'lax',
    maxAge: 60 * 10,
    path: '/'
  })
  params.set('state', state)

  return {
    url: `${baseUrl}?${params.toString()}`
  }
})
