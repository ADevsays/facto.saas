<script setup lang="ts">
import { ref, onMounted, onBeforeUnmount, watch } from 'vue'
import { useRouter } from 'vue-router'
import { useAddSaasModal } from '~/composables/useAddSaasModal'
import SaasBreadcrumb from '../components/SaasBreadcrumb.vue'
import SaasHeaderSection from '../sections/SaasHeaderSection.vue'
import SaasMetricsSection from '../sections/SaasMetricsSection.vue'
import SaasRevenueChart from '../components/SaasRevenueChart.vue'
import ClaimFounderModal from '../components/ClaimFounderModal.vue'
import InputMrrView from '../../input-mrr/views/InputMrrView.vue'
import BentoFeaturesSection from '../components/BentoFeaturesSection.vue'
import { useFounderSession } from '~/composables/useFounderSession'
import type { HistoryData } from '../composables/useRevenueChart'
import HuntProfileSection from '~/modules/hunt/sections/HuntProfileSection.vue'
import MoreStartupsSection from '../sections/MoreStartupsSection.vue'
import HuntDescriptionSection from '~/modules/hunt/sections/HuntDescriptionSection.vue'
import { useHuntProfile } from '~/modules/hunt/composables/useHuntProfile'

interface Props {
  saas: {
    id: string
    name: string | null
    logoUrl: string | null
    websiteUrl: string | null
    description: string | null
    mrr: number | null
    currency: string
    founderName: string | null
    founderAvatar?: string | null
    founderBio?: string | null
    founderEmail?: string | null
    hasFounderEmail?: boolean
    publishedAt: string
    views: number
    allTimeRevenue?: string | null
    country?: string
    countrySlug?: string
    countryFlag?: string
    history?: any
    categories?: { name: string; slug: string }[]
    provider?: string
    founderSocials?: { twitterUrl?: string; linkedinUrl?: string; instagramUrl?: string } | null
    lastSyncedAt?: number | null
    valueProposition?: string | null
    problemSolved?: string | null
    techStack?: string[]
    acquisitionChannels?: string[]
    factoMessage?: string | null
    faq?: { question: string; answer: string }[]
    githubRepo?: string | null
    hunt?: { entryId: string; tagline: string; score: number; upvotes: number; downvotes: number; viewerVote: -1 | 0 | 1; ratingAverage: number | null; ratingCount: number; commentsCount: number; hasDetails?: boolean } | null
  }
}

const props = defineProps<Props>()
const route = useRoute()
const router = useRouter()
const localePath = useLocalePath()
const { open: openSaasModal } = useAddSaasModal()
const { isOwnerOf, checkSession, isAuthenticated, startups } = useFounderSession()

// Detalle social de Hunt: una sola petición lazy con clave reactiva, después del perfil inicial.
// Si falla, el resto de la ficha y las métricas siguen visibles; solo la sección de comentarios muestra reintento.
const huntSlug = computed(() => String(route.params.slug || (props.saas as any)?.slug || ''))
const huntProfile = props.saas.hunt ? useHuntProfile(huntSlug) : null

// El riel derecho solo muestra "Mira más startups" si la ficha tiene contenido propio: propuesta de valor, problema que
// resuelve, descripción/capturas de Hunt o comentarios. Sin eso la columna queda mejor sin esa tarjeta (solo ahorra pintarla:
// el pie comparte la misma reserva de datos). Se guarda el slug de la ficha, no un booleano, para que al navegar entre fichas
// el desmontaje de la anterior no borre el valor de la nueva (Vue monta la nueva antes de desmontar la vieja).
const richSlug = useState<string>('facto_profile_rich_slug', () => '')
const ownSlug = String(route.params.slug || (props.saas as any)?.slug || '')
const profileHasRichContent = computed(() => Boolean(
  props.saas.valueProposition?.trim() || props.saas.problemSolved?.trim() || props.saas.hunt?.hasDetails || (props.saas.hunt?.commentsCount ?? 0) > 0
))
watch([profileHasRichContent, huntSlug], ([rich, slug]) => { richSlug.value = rich ? slug : '' }, { immediate: true })
onBeforeUnmount(() => { if (richSlug.value === ownSlug) richSlug.value = '' })

const showClaimModal = useState('claim-founder-modal-open', () => false)
const claimIntent = ref<'founder' | 'mrr'>('founder')
const history = ref<HistoryData | null>(null)
const historyMrr = ref<number | null>(props.saas.mrr)
const historyRevenue = ref<number | null>(null)
const historyLastSyncedAt = ref<number | null>(null)
const historyResolved = ref(false)
const providerKeyStatus = ref<'ok' | 'invalid' | 'permissions' | 'missing'>('ok')

const effectiveMrr = computed(() => historyResolved.value ? historyMrr.value : props.saas.mrr)
const effectiveAllTimeRevenue = computed(() => {
  if (!historyResolved.value) return props.saas.allTimeRevenue
  if (historyRevenue.value === null || historyRevenue.value < 0) return props.saas.allTimeRevenue || null
  if (historyRevenue.value === 0) return props.saas.provider ? '$0' : (props.saas.allTimeRevenue || null)
  if (historyRevenue.value >= 1_000_000) return `$${(historyRevenue.value / 1_000_000).toFixed(1)}M`.replace('.0', '')
  if (historyRevenue.value >= 1_000) return `$${(historyRevenue.value / 1_000).toFixed(1).replace('.0', '')}K`
  return `$${Math.round(historyRevenue.value)}`
})
const metricsSaas = computed(() => ({
  ...props.saas,
  allTimeRevenue: effectiveAllTimeRevenue.value,
  hasCachedHistory: Boolean(history.value || (historyRevenue.value !== null && historyRevenue.value > 0) || props.saas.allTimeRevenue),
}))

async function loadHistory() {
  const slug = (route.params.slug as string) || (props.saas as any)?.slug
  if (!slug) return

  try {
    const data = await $fetch<{
      history: HistoryData | null
      lastSyncedAt: number | null
      mrr: number | null
      revenue: number | null
      keyStatus?: 'ok' | 'invalid' | 'permissions' | 'missing'
    }>(`/api/saas/${encodeURIComponent(slug)}/history`)
    history.value = data.history
    historyMrr.value = data.mrr
    historyRevenue.value = data.revenue
    historyLastSyncedAt.value = data.lastSyncedAt
    providerKeyStatus.value = data.keyStatus ?? 'ok'
  } catch (error) {
    console.error('[saas profile] Unable to load financial history:', error)
  } finally {
    historyResolved.value = true
  }
}

const isVerifiedOwner = computed(() => {
  const currentSlug = (props.saas as any)?.slug || (route.params.slug as string)
  if (isOwnerOf(props.saas.founderEmail, props.saas.id)) return true
  if (currentSlug && isOwnerOf(props.saas.founderEmail, currentSlug)) return true
  if (isAuthenticated.value && startups.value.some(s => s.id === props.saas.id || (currentSlug && s.slug === currentSlug))) return true
  return false
})

onMounted(async () => {
  // Las verificaciones antiguas guardadas en localStorage (con email) ya no se usan para mostrar edición.
  if (import.meta.client) localStorage.removeItem(`facto_founder_verified_${props.saas.id}`)
  const historyRequest = loadHistory()
  await historyRequest
})

async function handleClaimFounder() {
  const slug = (route.params.slug as string) || (props.saas as any)?.slug
  if (!isAuthenticated.value) {
    await checkSession()
  }
  if (isVerifiedOwner.value || (isAuthenticated.value && startups.value.some(s => s.id === props.saas.id || s.slug === slug))) {
    router.push(localePath(`/dashboard/saas/${slug}`))
    return
  }
  if (props.saas.hasFounderEmail) {
    claimIntent.value = 'founder'
    showClaimModal.value = true
  }
}

function handleClaimClose() {
  showClaimModal.value = false
}

function handleClaimed(founder: { name: string; countrySlug: string }) {
  showClaimModal.value = false
  refreshNuxtData()
  const slug = (route.params.slug as string) || (props.saas as any)?.slug
  router.push(localePath(`/dashboard/saas/${slug}#mrr`))
}

function handleEditStartup(saasData: any) {
  showClaimModal.value = false
  const slug = (route.params.slug as string) || (props.saas as any)?.slug
  router.push(localePath(`/dashboard/saas/${slug}#mrr`))
}

async function handleClaim() {
  const slug = (route.params.slug as string) || (props.saas as any)?.slug
  if (!isAuthenticated.value) {
    await checkSession()
  }
  if (isVerifiedOwner.value || (isAuthenticated.value && startups.value.some(s => s.id === props.saas.id || s.slug === slug))) {
    router.push(localePath(`/dashboard/saas/${slug}#mrr`))
    return
  }
  if (props.saas.hasFounderEmail) {
    claimIntent.value = 'mrr'
    showClaimModal.value = true
  }
}
</script>

<template>
  <main class="min-h-screen bg-[#030305] text-white overflow-x-clip relative isolate flex flex-col items-center pt-12 md:pt-16 pb-20 px-4 md:px-6">
    <div class="absolute inset-0 z-[-1] pointer-events-none flex items-center justify-center">
      <div class="w-[80vw] h-[80vw] max-w-[800px] max-h-[800px] bg-[#00D4FF]/5 rounded-full blur-[120px] opacity-50"></div>
    </div>

    <SaasBreadcrumb :name="saas.name" />
    <SaasHeaderSection :saas="saas" :hunt="saas.hunt" :is-verified-owner="isVerifiedOwner" @edit="handleClaimFounder" />
    <SaasMetricsSection :saas="metricsSaas" :mrr-status="providerKeyStatus" :is-verified-owner="isVerifiedOwner" @claim-founder="handleClaimFounder" />
    <SaasRevenueChart :mrr="effectiveMrr" :currency="saas.currency" :history="history" :provider="saas.provider" :key-status="providerKeyStatus" :last-synced-at="historyLastSyncedAt" :founder-name="saas.founderName" :is-verified-owner="isVerifiedOwner" :views="saas.views" :loading="!historyResolved" @claim="handleClaim" @claim-founder="handleClaimFounder" />

    <!-- Con Hunt: trayectoria, recuadro (cabecera, descripción, capturas y comentarios), propuesta y resto, repositorio, fundador y preguntas. -->
    <template v-if="saas.hunt && huntProfile">
      <HuntDescriptionSection :name="saas.name || ''" :logo-url="saas.logoUrl" :website-url="saas.websiteUrl" :tagline="saas.hunt.tagline" :launch-date="huntProfile.data.value?.launchDate" :long-description="huntProfile.data.value?.longDescription" :media="huntProfile.data.value?.media" :pending="huntProfile.pending.value" :expected="saas.hunt.hasDetails ?? false">
        <HuntProfileSection :summary="saas.hunt" :data="huntProfile.data.value" :pending="huntProfile.pending.value" :error="huntProfile.error.value" :refresh="huntProfile.refresh" />
      </HuntDescriptionSection>
      <BentoFeaturesSection part="cards" :saas="saas" />
      <BentoFeaturesSection part="github" :saas="saas" />
      <BentoFeaturesSection part="founder" :saas="saas" />
      <BentoFeaturesSection part="faq" :saas="saas" />
    </template>
    <!-- Sin participación en Hunt el orden original se mantiene. -->
    <BentoFeaturesSection v-else :saas="saas" />

    <!-- Pie: 3 startups distintas de las 10 de la tarjeta lateral; comparten la misma reserva cacheada (sin peticiones extra). -->
    <MoreStartupsSection :current-slug="huntSlug" />

    <div class="w-full max-w-5xl mx-auto mt-4 relative z-10">
      <div class="w-full h-px bg-gradient-to-r from-transparent via-white/10 to-transparent"></div>
    </div>

    <!-- Add MRR Component -->
    <div class="w-full max-w-5xl mx-auto mt-8 -mb-8 relative z-10">
      <InputMrrView />
    </div>

    <!-- Claim Founder & MRR Modal -->
    <ClaimFounderModal
      :saas-id="saas.id"
      :saas-name="saas.name"
      :current-founder-name="saas.founderName"
      :founder-email="saas.founderEmail ?? null"
      :intent="claimIntent"
      @close="handleClaimClose"
      @claimed="handleClaimed"
      @edit-startup="handleEditStartup"
    />
  </main>
</template>

<style scoped>
.fade-enter-active, .fade-leave-active { transition: opacity 0.3s ease; }
.fade-enter-from, .fade-leave-to { opacity: 0; }
.backdrop-leave-active { transition: opacity 0.3s ease; }
.backdrop-leave-to { opacity: 0; }
</style>
