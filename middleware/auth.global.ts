export default defineNuxtRouteMiddleware(async (to) => {
  // Comparación sin distinguir mayúsculas y sin prefijo de idioma (/en).
  const lowerPath = to.path.toLowerCase()
  const isEn = /^\/en(\/|$)/.test(lowerPath)
  const pathWithoutLocale = isEn ? lowerPath.replace(/^\/en(?=\/|$)/, '') || '/' : lowerPath
  const isDashboard = pathWithoutLocale === '/dashboard' || pathWithoutLocale.startsWith('/dashboard/')
  if (!isDashboard) return

  const { isAuthenticated, checkSession } = useFounderSession()
  await checkSession()

  if (!isAuthenticated.value) {
    const redirectPath = isEn ? '/en' : '/'
    return navigateTo({
      path: redirectPath,
      query: { login: '1' }
    })
  }
})
