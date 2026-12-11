<script setup lang="ts">
import { Analytics } from '@vercel/analytics/nuxt'
import AdsBandSection from '~/modules/ads/sections/AdsBandSection.vue'
import AdsRightRailSection from '~/modules/ads/sections/AdsRightRailSection.vue'
import AdsBandBottomSection from '~/modules/ads/sections/AdsBandBottomSection.vue'
import AddSaasModal from '~/modules/add-saas/components/AddSaasModal.vue'
import AddAdModal from '~/modules/ads/components/AddAdModal.vue'
import AdFreeModal from '~/modules/ads/components/AdFreeModal.vue'
import OtpModal from '~/components/OtpModal.vue'
import TelegramPopup from '~/components/TelegramPopup.vue'
import GlobalFooter from '~/ui/sections/GlobalFooter.vue'
import { useAddAdModal } from '~/composables/useAddAdModal'
import { useLanguage } from '~/composables/useLanguage'
import { useAdPreferences } from '~/composables/useAdPreferences'
import { useLoginModal } from '~/composables/useLoginModal'
import { parseAdSlotParam } from '~/utils/sensitiveQuery'

const route = useRoute()
const isInfoPage = computed(() => route.path === '/info')
const isHome = computed(() => route.path === '/' || /^\/en\/?$/.test(route.path))

useHead({
  script: [
    {
      innerHTML: `!function(w,d,s,u,n,a,b){if(w[n])return;a=w[n]={q:[],t:+new Date,s:[],o:u,track:function(){a.q.push([+new Date].concat([].slice.call(arguments)))},setScope:function(){a.s=[].slice.call(arguments).filter(function(x){return typeof x==="string"});a.q.push([+new Date,"setScope"].concat(a.s))},scope:function(){var c=[].slice.call(arguments);return{track:function(){a.q.push([+new Date].concat([].slice.call(arguments)).concat([{__scope:c}]))}}}};b=d.createElement(s);b.async=1;b.src=u+"/s.js";d.getElementsByTagName(s)[0].parentNode.insertBefore(b,d.getElementsByTagName(s)[0])}(window,document,"script","https://t.whop.tw","whop");whop.setScope("biz_LGcptk06n8Q82U");whop.track("page");`
    }
  ]
})

watch(() => route.fullPath, () => {
  if (import.meta.client && typeof window !== 'undefined' && (window as any).whop) {
    (window as any).whop.track('page')
  }
})

const { openForSetup, openCta } = useAddAdModal()
const { detectLanguage } = useLanguage()
const { showAds, checkPreferences } = useAdPreferences()
const { open: openLoginModal } = useLoginModal()

const checkLoginQuery = () => {
  if (route.query.login === '1') {
    openLoginModal()
    if (typeof window !== 'undefined') {
      const nextQuery = { ...route.query }
      delete nextQuery.login
      const search = new URLSearchParams(nextQuery as any).toString()
      const newUrl = window.location.pathname + (search ? `?${search}` : '')
      window.history.replaceState({}, document.title, newUrl)
    }
  }
}

onMounted(async () => {
  await checkPreferences()

  if (route.path === '/') {
    await detectLanguage()
  }

  checkLoginQuery()

  if (route.query.action === 'buy_ad' || route.query.buy_ad === 'true') {
    openCta('url_action')
    if (typeof window !== 'undefined') {
      const nextQuery = { ...route.query }
      delete nextQuery.action
      delete nextQuery.buy_ad
      const search = new URLSearchParams(nextQuery as any).toString()
      const newUrl = window.location.pathname + (search ? `?${search}` : '')
      window.history.replaceState({}, document.title, newUrl)
    }
  }

  if (route.query.ad_setup === 'true') {
    const slot = parseAdSlotParam(route.query.slot)
    const token = typeof route.query.token === 'string' ? route.query.token : undefined
    openForSetup(slot, token)

    if (typeof window !== 'undefined') {
      window.history.replaceState(window.history.state, document.title, window.location.pathname)
    }
  }
})

watch(() => route.query.login, () => {
  checkLoginQuery()
})
</script>

<template>
  <div class="relative min-h-screen bg-[#030305] text-white font-sans selection:bg-cyan-500/30 [overflow-anchor:none]">
    <NuxtLoadingIndicator color="#00D4FF" :height="2" :throttle="150" />
    <AdsBandSection v-if="!isInfoPage && showAds" />
    <div :class="{ 'page-with-ad-rails': !isInfoPage && showAds }">
      <slot />
      <!-- Columna derecha: rail fijo en xl; en móvil/tablet fluye aquí, antes del footer -->
      <AdsRightRailSection v-if="!isInfoPage && showAds" variant="rail" />
      <!-- Móvil/tablet: bloque en el flujo, antes del footer. En la home lo monta la propia vista, entre ranking y categorías. -->
      <div v-if="!isInfoPage && showAds && !isHome" class="xl:hidden px-4 sm:px-6 pt-4">
        <AdsRightRailSection variant="inline" />
      </div>
      <GlobalFooter v-if="!isInfoPage" />
    </div>
    <AdsBandBottomSection v-if="!isInfoPage && showAds" />
    <Analytics />
    <AddSaasModal />
    <AddAdModal />
    <OtpModal />
    <AdFreeModal />
    <TelegramPopup />
  </div>
</template>

<style>
:root {
  --ad-rail-width: 16.4vw;
  --right-rail-width: 17.22vw; /* 16.4vw + 5% */
}
@media (max-width: 1279px) {
  .page-with-ad-rails { padding-bottom: calc(76px + env(safe-area-inset-bottom, 0px)); }
}
@media (min-width: 1280px) {
  .page-with-ad-rails {
    margin-left: var(--ad-rail-width);
    margin-right: var(--right-rail-width);
    min-width: 0;
    padding-inline: calc((100% - var(--ad-rail-width) - var(--right-rail-width)) * 0.003);
  }
  .page-with-ad-rails .max-w-5xl {
    max-width: 100%;
  }
}

/* Reset global y transiciones base */
html, body {
  margin: 0;
  padding: 0;
  background-color: #030305;
  overflow-anchor: none;
}

/* Scrollbar custom */
::-webkit-scrollbar {
  width: 4px;
  height: 4px;
}
::-webkit-scrollbar-track {
  background: transparent;
}
::-webkit-scrollbar-thumb {
  background: rgba(255, 255, 255, 0.08);
  border-radius: 999px;
  transition: background 0.3s ease;
}
::-webkit-scrollbar-thumb:hover {
  background: rgba(0, 212, 255, 0.35);
  box-shadow: 0 0 6px rgba(0, 212, 255, 0.3);
}
/* Firefox */
* {
  scrollbar-width: thin;
  scrollbar-color: rgba(255,255,255,0.08) transparent;
}

.page-enter-active,
.page-leave-active {
  transition: opacity 0.2s ease;
}
.page-enter-from,
.page-leave-to {
  opacity: 0;
}

.glass-fluid-btn {
    color: #fff;
    background: linear-gradient(
        120deg, 
        rgba(255, 255, 255, 0) 30%, 
        rgba(255, 255, 255, 0.15) 50%, 
        rgba(255, 255, 255, 0) 70%
    );
    background-size: 200% auto;
    border: 1px solid rgba(255, 255, 255, 0.1);
    animation: shine 12s ease-in-out infinite;
    transition: all 0.4s ease;
}

.glass-fluid-btn:hover {
    border-color: rgba(0, 212, 255, 0.5);
    background-color: rgba(0, 212, 255, 0.1);
    transform: translateY(-1px);
    box-shadow: 0 0 20px rgba(0, 212, 255, 0.1);
}

@keyframes shine {
    0% { background-position: -100% 0; }
    100% { background-position: 100% 0; }
}
</style>
