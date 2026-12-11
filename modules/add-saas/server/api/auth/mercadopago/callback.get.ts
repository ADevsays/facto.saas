import { defineEventHandler, getQuery, createError, setCookie, getCookie, deleteCookie, setResponseStatus } from 'h3'
import { timingSafeEqual } from 'node:crypto'
import { mercadopagoService } from '../../../services/mercadopago.service'
import { signMpVerifiedMrr } from '../../../utils/mp-mrr-token'

function statesMatch(received: string, expected: string): boolean {
  const a = Buffer.from(received, 'utf8')
  const b = Buffer.from(expected, 'utf8')
  return a.length === b.length && timingSafeEqual(a, b)
}

function oauthErrorPage(message: string): string {
  return `
      <!DOCTYPE html>
      <html>
        <body style="background: #030305; color: white; display: flex; items-center; justify-content: center; height: 100vh;">
          <div style="text-align: center;">
            <p style="color: #ff4444;">${message}</p>
            <button onclick="window.close()">Cerrar</button>
          </div>
        </body>
      </html>
    `
}

export default defineEventHandler(async (event) => {
  const query = getQuery(event)
  const code = typeof query.code === 'string' ? query.code : ''
  const config = useRuntimeConfig(event)

  if (!code) {
    throw createError({
      statusCode: 400,
      message: 'Authorization code is missing'
    })
  }

  // El state debe coincidir con la cookie httpOnly que se creó al iniciar la conexión.
  const expectedState = getCookie(event, 'mp_oauth_state') || ''
  const receivedState = typeof query.state === 'string' ? query.state : ''
  deleteCookie(event, 'mp_oauth_state', { path: '/' })
  if (!expectedState || !receivedState || !statesMatch(receivedState, expectedState)) {
    setResponseStatus(event, 400)
    return oauthErrorPage('Solicitud de conexión inválida. Vuelve a intentarlo desde Facto.')
  }

  try {
    // Exchange code for access_token
    const tokenRes: any = await $fetch('https://api.mercadopago.com/oauth/token', {
      method: 'POST',
      headers: {
        'Accept': 'application/json',
        'Content-Type': 'application/x-www-form-urlencoded'
      },
      body: new URLSearchParams({
        client_id: config.mpClientId!,
        client_secret: config.mpClientSecret!,
        grant_type: 'authorization_code',
        code,
        redirect_uri: config.mpRedirectUri
      }).toString()
    })

    const accessToken = tokenRes.access_token

    // Calculate MRR with the new token
    const result = await mercadopagoService.getMrr(accessToken)
    if (!result.valid || typeof result.mrr !== 'number') {
      // Un fallo de la API no se presenta como MRR verificado.
      console.error('[MP OAuth] MRR verification failed:', result.error)
      return oauthErrorPage('No pudimos verificar tu MRR en Mercado Pago. Inténtalo de nuevo en unos minutos.')
    }

    // Store the signed MRR in a secure cookie for the publish endpoint
    const signedMrr = signMpVerifiedMrr(result.mrr)
    if (signedMrr) {
      setCookie(event, 'mp_verified_mrr', signedMrr, {
        httpOnly: true,
        secure: process.env.NODE_ENV === 'production',
        sameSite: 'lax',
        maxAge: 60 * 10, // 10 minutes session
        path: '/'
      })
    }

    // Script to communicate with the main window and close the popup
    return `
      <!DOCTYPE html>
      <html>
        <head><title>Facto Verification</title></head>
        <body style="background: #030305; color: white; font-family: sans-serif; display: flex; items-center; justify-content: center; height: 100vh; margin: 0;">
          <div style="text-align: center;">
            <p>Verificando MRR...</p>
            <script>
              window.opener.postMessage({ 
                type: 'MP_AUTH_SUCCESS', 
                mrr: ${result.mrr},
                detected: true
              }, window.location.origin);
              setTimeout(() => window.close(), 1000);
            </script>
          </div>
        </body>
      </html>
    `
  } catch (error: any) {
    console.error('MP OAuth Error:', error)
    return `
      <!DOCTYPE html>
      <html>
        <body style="background: #030305; color: white; display: flex; items-center; justify-content: center; height: 100vh;">
          <div style="text-align: center;">
            <p style="color: #ff4444;">Error de conexión con Mercado Pago</p>
            <button onclick="window.close()">Cerrar</button>
          </div>
        </body>
      </html>
    `
  }
})
