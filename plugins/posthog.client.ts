import posthog from 'posthog-js'
import type { PostHog, PostHogInterface } from 'posthog-js'
import { stripSensitiveParams, stripSensitiveQueryFromUrl } from '~/utils/sensitiveQuery'

export default defineNuxtPlugin(async (nuxtApp) => {
  const runtimeConfig = useRuntimeConfig()
  const { publicKey, host, posthogDefaults } = runtimeConfig.public.posthog

  if (!publicKey || !host) {
    if (import.meta.dev) {
      if (!publicKey) {
        console.error('NUXT_PUBLIC_POSTHOG_PROJECT_TOKEN variable required by PostHog is missing or un-configured, this causes events to be silently missed. This error stops appearing once NUXT_PUBLIC_POSTHOG_PROJECT_TOKEN is configured')
      }

      if (!host) {
        console.error('NUXT_PUBLIC_POSTHOG_HOST variable required by PostHog is missing or un-configured, this causes events to be silently missed. This error stops appearing once NUXT_PUBLIC_POSTHOG_HOST is configured')
      }
    }

    // Sin PostHog configurado: $posthog queda sin definir (los llamadores usan $posthog?.).
    return { provide: { posthog: undefined as unknown as PostHog } }
  }

  // Esperar la primera navegación de vue-router, luego quitar ?token/ad_setup/slot antes de que PostHog capture la página.
  await useRouter().isReady()
  stripSensitiveQueryFromUrl()

  const posthogClient = posthog.init(publicKey, {
    api_host: host,
    ui_host: 'https://us.posthog.com',
    defaults: posthogDefaults as any,
    // Join browser and Nuxt API captures to the same authenticated session.
    tracing_headers: [window.location.hostname],
    sanitize_properties: (properties) => {
      if (typeof properties.$current_url === 'string') {
        try {
          properties.$current_url = stripSensitiveParams(properties.$current_url)
        } catch {
          delete properties.$current_url
        }
      }
      return properties
    },
    loaded: (client: PostHogInterface) => {
      if (import.meta.dev) client.debug()
    }
  })

  nuxtApp.hook('vue:error', (error) => {
    posthogClient.captureException(error)
  })

  return {
    provide: {
      posthog: posthogClient as PostHog
    }
  }
})
