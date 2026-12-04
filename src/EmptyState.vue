<script setup>
import illustration from './assets/empty-records.webp'

defineProps({
  message: { type: String, required: true },
  actionLabel: { type: String, required: true },
})
defineEmits(['action'])
</script>

<template>
  <div class="empty-state">
    <img :src="illustration" width="104" height="104" alt="" class="empty-state-illustration" />
    <p>{{ message }}</p>
    <button class="button button-primary full" type="button" @click="$emit('action')">{{ actionLabel }}</button>
  </div>
</template>

<style scoped>
.empty-state { display: grid; min-width: 0; justify-items: center; gap: 10px; padding: 23px 14px 25px; color: var(--neon-ink); text-align: center; }
.empty-state-illustration { display: block; width: 104px; height: 104px; object-fit: contain; }
.empty-state p { max-width: 28ch; font-size: 14px; line-height: 1.5; overflow-wrap: anywhere; }
</style>
