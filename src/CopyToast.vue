<script setup>
import { computed } from 'vue'
import { demo } from './demo-platform.js'

const props = defineProps({ target: { type: Object, default: null } })
const message = computed(() => demo.copyFeedback.value?.target === props.target ? demo.copyFeedback.value.message : '')
</script>

<template>
  <div class="copy-toast-region" role="status" aria-atomic="true">
    <Transition name="copy-toast-slide">
      <p v-if="message" class="copy-toast">{{ message }}</p>
    </Transition>
  </div>
</template>

<style>
.copy-toast-region {
  position: fixed;
  z-index: 8;
  inset: auto 0 calc(var(--safe-bottom) + 14px);
  display: grid;
  justify-items: center;
  pointer-events: none;
}
.bottom-bar ~ .copy-toast-region { bottom: calc(var(--tab-height) + var(--safe-bottom) + 14px); }
.copy-toast {
  max-width: min(calc(100vw - 32px), 400px);
  padding: 10px 16px;
  border: 1px solid var(--secondary-line);
  border-radius: 12px;
  background: var(--secondary-surface);
  color: var(--secondary-text);
  box-shadow: 0 6px 22px rgb(0 0 0 / 34%);
  font-size: 14px;
  font-weight: 650;
  line-height: 1.45;
  text-align: center;
  overflow-wrap: anywhere;
}
@media (prefers-reduced-motion: no-preference) {
  .copy-toast-slide-enter-active, .copy-toast-slide-leave-active { transition: opacity 180ms ease, transform 180ms ease; }
  .copy-toast-slide-enter-from, .copy-toast-slide-leave-to { opacity: 0; transform: translateY(12px); }
}
</style>
