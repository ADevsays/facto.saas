import { useAddSaasModal } from '~/composables/useAddSaasModal'
import { useSaasList } from '~/composables/useSaasList'
import { SingleFlight } from '../utils/submission'
import type { PaymentProvider } from '../types'
import { huntTaglineHasLink, huntTaglineProblem } from '~/modules/hunt/utils/tagline'

export function useAddSaasForm() {
  const { close, prefillData, source } = useAddSaasModal()
  const { $posthog } = useNuxtApp()
  
  const provider = ref<PaymentProvider | 'none'>('stripe')
  const apiKey = ref('')
  const detectedMrr = ref<number | null>(null)
  const huntTagline = ref('')
  const huntLongDescription = ref('')
  const putInHunt = ref(true)
  
  const form = ref({
    id: undefined as string | undefined,
    name: '',
    websiteUrl: '',
    founderEmail: '',
    founderName: undefined as string | undefined,
    categorySlugs: [] as string[],
    countrySlug: 'global',
    logoUrl: undefined as string | undefined,
    logoFileBase64: undefined as string | undefined,
    startupType: undefined as string | undefined,
  })

  const loading = ref(false)
  const success = ref(false)
  const error = ref('')
  const publishedData = ref<any>(null)
  const submitGate = new SingleFlight<void>()

  // Formulario normal (no lanzamiento): la casilla "Poner en Hunt" solo aplica al alta nueva.
  const huntTaglineOptIn = computed(() => source.value !== 'hunt' && !form.value.id && putInHunt.value)
  const huntTaglineIssue = computed(() => huntTaglineProblem(huntTagline.value))
  const huntTaglineValid = computed(() => huntTaglineIssue.value === null)
  const huntSubmitBlocked = computed(() => huntTaglineOptIn.value && !huntTaglineValid.value)

  function applyPrefill() {
    if (!prefillData.value) return
    const d = prefillData.value
    form.value.id = d.id
    form.value.name = d.name || ''
    form.value.websiteUrl = d.websiteUrl || ''
    form.value.founderEmail = d.founderEmail || ''
    form.value.founderName = d.founderName || undefined
    form.value.categorySlugs = d.categorySlugs || []
    form.value.countrySlug = d.countrySlug || ''
    form.value.logoUrl = d.logoUrl
    form.value.startupType = d.type || d.startupType || d.description
    if (d.providerSlug) provider.value = d.providerSlug
  }

  watch(prefillData, (val) => {
    if (val) applyPrefill()
  }, { immediate: true })

  function onSubmit() {
    return submitGate.run(async () => {
      if (!form.value.name || !form.value.categorySlugs.length || !form.value.founderEmail) {
        error.value = 'Por favor completa los campos obligatorios.'
        setTimeout(() => { error.value = '' }, 4000)
        return
      }
      if (source.value === 'hunt' && huntTagline.value.trim().length < 10) {
        error.value = 'La frase de lanzamiento debe tener al menos 10 caracteres.'
        setTimeout(() => { error.value = '' }, 4000)
        return
      }
      if (source.value === 'hunt' && huntLongDescription.value.length > 2000) {
        error.value = 'La descripción detallada permite hasta 2000 caracteres.'
        setTimeout(() => { error.value = '' }, 4000)
        return
      }
      if (huntTagline.value.length > 140) {
        error.value = 'La frase de lanzamiento permite hasta 140 caracteres.'
        setTimeout(() => { error.value = '' }, 4000)
        return
      }
      if ((source.value === 'hunt' || huntTaglineOptIn.value) && huntTaglineHasLink(huntTagline.value)) {
        error.value = 'La frase no puede incluir enlaces ni dominios.'
        setTimeout(() => { error.value = '' }, 4000)
        return
      }

      if (huntSubmitBlocked.value) {
        error.value = 'La frase para Hunt debe tener entre 10 y 140 caracteres.'
        setTimeout(() => { error.value = '' }, 4000)
        return
      }

      loading.value = true
      error.value = ''

      try {
      const payload = {
        ...form.value,
        id: form.value.id,
        providerSlug: provider.value === 'none' ? undefined : provider.value,
        providerKey: apiKey.value || undefined,
        isIncognito: false,
        source: source.value,
        hunt: source.value === 'hunt'
          ? { tagline: huntTagline.value.trim(), longDescription: huntLongDescription.value.trim() || null }
          : huntTaglineOptIn.value ? { tagline: huntTagline.value.trim() } : undefined,
        putInHunt: huntTaglineOptIn.value
      }

      const response = await $fetch<any>(source.value === 'hunt' ? '/api/hunt/submit' : '/api/publish', {
        method: 'POST',
        body: payload
      })

      publishedData.value = response
      const wasUpdate = !!form.value.id
      $posthog?.capture(wasUpdate ? 'startup_submission_updated' : 'startup_submitted', {
        provider: provider.value,
        category_count: form.value.categorySlugs.length,
        submission_status: response.status
      })

      const { fetchAll } = useSaasList()
      fetchAll(true).catch(() => {})

      close()

      setTimeout(() => {
        success.value = true

        if (wasUpdate || response.status === 'pending_review') {
          setTimeout(() => {
            success.value = false
            reset()
            if (wasUpdate) window.location.reload()
          }, 2500)
        }
      }, 400)
      } catch (e: any) {
        error.value = e.data?.message || 'Error al publicar. Inténtalo de nuevo.'
        setTimeout(() => { error.value = '' }, 5000)
      } finally {
        loading.value = false
      }
    })
  }

  function reset() {
    provider.value = 'stripe'
    apiKey.value = ''
    form.value = { id: undefined, name: '', websiteUrl: '', founderEmail: '', founderName: undefined, categorySlugs: [], countrySlug: 'global', logoUrl: undefined, logoFileBase64: undefined, startupType: undefined }
    error.value = ''
    detectedMrr.value = null
    huntTagline.value = ''
    huntLongDescription.value = ''
    putInHunt.value = true
    publishedData.value = null
  }

  return {
    provider,
    apiKey,
    detectedMrr,
    huntTagline,
    huntLongDescription,
    putInHunt,
    huntTaglineOptIn,
    huntTaglineValid,
    huntTaglineIssue,
    huntSubmitBlocked,
    form,
    loading,
    success,
    error,
    publishedData,
    onSubmit,
    reset,
    applyPrefill
  }
}
