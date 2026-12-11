<script setup lang="ts">
import MrrInputSection from '../sections/MrrInputSection.vue'

defineProps<{
  fullWidth?: boolean
}>()
</script>

<template>
  <div :class="['flex items-center justify-center', fullWidth ? 'w-full !my-0' : 'mt-[21px] mb-4 md:mt-[29px] md:mb-8']">
    <MrrInputSection :full-width="fullWidth" />
  </div>
</template>
