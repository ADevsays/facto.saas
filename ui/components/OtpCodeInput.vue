<script setup lang="ts">
import { nextTick, ref, watch } from 'vue'

const props = withDefaults(defineProps<{ modelValue?: string; length?: number; disabled?: boolean; label?: string }>(), { modelValue: '', length: 6, disabled: false, label: 'Código' })
const emit = defineEmits<{ 'update:modelValue': [code: string]; complete: [code: string] }>()

const digits = ref<string[]>(Array.from({ length: props.length }, (_, index) => props.modelValue[index] ?? ''))
const inputs = ref<HTMLInputElement[]>([])

watch(() => props.modelValue, (value) => {
  if (value === digits.value.join('')) return
  digits.value = Array.from({ length: props.length }, (_, index) => value[index] ?? '')
})

function commit() {
  const code = digits.value.join('')
  emit('update:modelValue', code)
  if (code.length === props.length && digits.value.every(Boolean)) emit('complete', code)
}

function focus(index = 0) {
  nextTick(() => {
    const target = inputs.value[Math.min(Math.max(index, 0), props.length - 1)]
    target?.focus()
    target?.select()
  })
}

function clear() {
  digits.value = Array.from({ length: props.length }, () => '')
  emit('update:modelValue', '')
  focus(0)
}

function fillFrom(start: number, raw: string) {
  const chars = raw.replace(/\D/g, '').split('')
  if (!chars.length) return
  const from = chars.length >= props.length ? 0 : start
  chars.slice(0, props.length - from).forEach((char, offset) => { digits.value[from + offset] = char })
  commit()
  focus(Math.min(from + chars.length, props.length - 1))
}

function onInput(index: number, event: Event) {
  const target = event.target as HTMLInputElement
  const value = target.value.replace(/\D/g, '')
  if (value.length > 1) { target.value = digits.value[index] ?? ''; fillFrom(index, value); return }
  digits.value[index] = value
  target.value = value
  commit()
  if (value && index < props.length - 1) focus(index + 1)
}

function onPaste(index: number, event: ClipboardEvent) {
  event.preventDefault()
  fillFrom(index, event.clipboardData?.getData('text') ?? '')
}

function onKeydown(index: number, event: KeyboardEvent) {
  if (event.key === 'Backspace') {
    if (digits.value[index]) { digits.value[index] = ''; commit(); return }
    if (index > 0) { event.preventDefault(); digits.value[index - 1] = ''; commit(); focus(index - 1) }
  } else if (event.key === 'ArrowLeft' && index > 0) { event.preventDefault(); focus(index - 1) }
  else if (event.key === 'ArrowRight' && index < props.length - 1) { event.preventDefault(); focus(index + 1) }
}

defineExpose({ focus, clear })
</script>

<template>
  <!-- 6 casillas que ocupan todo el ancho (1fr) con un separador 3 + 3; en móvil ~52px de alto y 24px de fuente (sin zoom en iOS). -->
  <div class="otp-input flex w-full items-stretch gap-1.5 min-[400px]:gap-2 sm:gap-2.5" role="group" :aria-label="label">
    <template v-for="(_, index) in length" :key="index">
      <span v-if="length === 6 && index === 3" class="w-1.5 sm:w-2.5 shrink-0 self-center h-px bg-white/15" aria-hidden="true" />
      <input
        :ref="(el) => { if (el) inputs[index] = el as HTMLInputElement }"
        :value="digits[index]"
        type="text"
        inputmode="numeric"
        pattern="[0-9]*"
        maxlength="6"
        enterkeyhint="done"
        :autocomplete="index === 0 ? 'one-time-code' : 'off'"
        :disabled="disabled"
        :aria-label="`${label} ${index + 1}`"
        class="min-w-0 flex-1 h-[52px] min-[400px]:h-14 sm:h-16 text-center text-2xl sm:text-[1.75rem] font-mono font-semibold text-white caret-[#00D4FF] rounded-xl sm:rounded-2xl bg-white/[0.05] border border-white/15 focus:outline-none focus:border-[#00D4FF] focus:bg-[#00D4FF]/[0.07] focus:shadow-[0_0_0_3px_rgba(0,212,255,0.15)] transition-all disabled:opacity-50"
        :class="digits[index] ? 'border-[#00D4FF]/50 bg-[#00D4FF]/[0.06] text-[#00D4FF]' : ''"
        @input="onInput(index, $event)"
        @paste="onPaste(index, $event)"
        @keydown="onKeydown(index, $event)"
        @focus="($event.target as HTMLInputElement).select()"
      />
    </template>
  </div>
</template>
