<script setup>
import { ref, watch } from 'vue'
import { demo } from './demo-platform.js'

const props = defineProps({ modelValue: { type: String, default: '' } })
const emit = defineEmits(['update:modelValue'])
const input = ref(props.modelValue)
const { l } = demo
watch(() => props.modelValue, (value) => { input.value = value })
</script>

<template>
  <form class="order-number-search" role="search" @submit.prevent="emit('update:modelValue', input.trim())">
    <input v-model="input" type="search" maxlength="16" spellcheck="false" autocapitalize="off" autocomplete="off"
      :placeholder="l('搜索订单编号', 'Search order number')" :aria-label="l('搜索订单编号', 'Search order number')">
    <button type="submit" class="button button-secondary">{{ l('搜索', 'Search') }}</button>
  </form>
</template>

<style scoped>
.order-number-search { display: flex; gap: 8px; }
.order-number-search input { flex: 1; min-width: 0; min-height: 44px; padding-inline: 12px; border: 1px solid var(--line); border-radius: 10px; background: var(--surface); color: inherit; font: inherit; }
.order-number-search .button { flex: none; width: auto; min-height: 44px; padding-inline: 14px; }
</style>
