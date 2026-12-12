<script setup>
import DialogSheet from './DialogSheet.vue'
import { demo } from './demo-platform.js'
import './rental-info-dialog.css'

defineProps({ title: { type: String, required: true } })
defineEmits(['close'])

const acknowledgements = {
  en: 'Got it', hi: 'समझ गया', es: 'Entendido', ar: 'فهمت', fr: 'Compris',
  bn: 'বুঝেছি', pt: 'Entendi', id: 'Mengerti', ur: 'سمجھ گیا',
}
</script>

<template>
  <DialogSheet class="rental-cost-dialog" :title="title" @close="$emit('close')">
    <template #heading>
      <span class="rental-cost-badge" aria-hidden="true"><span>i</span></span>
      <span class="rental-cost-heading">{{ title }}</span>
    </template>
    <template #default="{ close }">
      <slot />
      <button type="button" class="button button-primary full rental-cost-acknowledge" @click="close">
        {{ acknowledgements[demo.locale.value] ?? '我知道了' }}
      </button>
    </template>
  </DialogSheet>
</template>
