import { ref } from 'vue'
import type { AdModalSource } from '../const/analytics'
import { normalizeAdModalSource } from '../utils/ad-analytics'
import { useAdAnalytics } from './useAdAnalytics'

const isOpen = ref(false)
const source = ref<AdModalSource>('dashboard')

export function useAdFreeModal() {
  const analytics = useAdAnalytics()

  function open(origin?: AdModalSource) {
    source.value = normalizeAdModalSource(origin, 'dashboard')
    isOpen.value = true
    analytics.trackFreeModalOpened(source.value)
  }

  function close() {
    isOpen.value = false
  }

  return {
    isOpen,
    source,
    open,
    close
  }
}
