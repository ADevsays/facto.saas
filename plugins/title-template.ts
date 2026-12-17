import { formatPageTitle } from '~/utils/pageTitle'

// Plantilla global: sustituye la de @nuxtjs/seo ("%s | Facto", prioridad baja)
// para que ninguna página repita la marca.
export default defineNuxtPlugin(() => {
  useHead({ titleTemplate: (title?: string) => formatPageTitle(title) })
})
