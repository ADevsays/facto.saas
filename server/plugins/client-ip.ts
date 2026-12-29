// Detrás de Traefik (VPS) no hay Vercel que fije las cabeceras de IP, así que
// el cliente podría falsificarlas. Quitamos las que suplantan a Vercel y copiamos
// la IP real que fija Traefik (x-real-ip) a x-vercel-forwarded-for, que es la que
// leen los límites de votos, OTP y Stripe. Solo se activa con TRUST_PROXY_HEADERS=true.
export default defineNitroPlugin((nitroApp) => {
  if (process.env.TRUST_PROXY_HEADERS !== 'true') return

  nitroApp.hooks.hook('request', (event) => {
    const headers = event.node.req.headers

    // (a) Eliminar cabeceras que solo Vercel fijaba: el cliente podría enviarlas.
    delete headers['x-vercel-forwarded-for']
    delete headers['x-vercel-ip-country']

    // (b) Traefik fija x-real-ip con la IP del cliente; la exponemos bajo el nombre que usan los límites.
    const realIp = typeof headers['x-real-ip'] === 'string' ? headers['x-real-ip'].trim() : ''
    if (realIp) headers['x-vercel-forwarded-for'] = realIp
  })
})
