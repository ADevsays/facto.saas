// Unifica las URLs sin barra final: /stats/ y /terminos/ devolvían 200 con el mismo
// contenido que /stats y /terminos. Se redirige con 301 conservando la query string.
// La raíz, la API, los assets de Nuxt y el sitemap quedan fuera.
export default defineEventHandler((event) => {
  if (event.method !== 'GET') return

  const url = getRequestURL(event)
  const path = url.pathname
  if (path === '/' || !path.endsWith('/')) return
  if (/^\/(api|_nuxt|__sitemap__)(\/|$)/.test(path)) return

  const clean = path.replace(/\/+$/, '') || '/'
  return sendRedirect(event, `${clean}${url.search}`, 301)
})
