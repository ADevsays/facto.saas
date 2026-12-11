<script setup lang="ts">
import AdminHuntView from '~/modules/hunt/components/AdminHuntView.vue'
definePageMeta({ ssr: false })
useHead({ title: 'Admin Hunt | Facto', meta: [{ name: 'robots', content: 'noindex, nofollow, noarchive' }] })
</script>

<template><AdminHuntView /></template>
