<script setup>
import { demo } from './demo-platform.js'

defineProps({ number: { type: String, default: '' } })
const { l, copyText } = demo
</script>

<template>
  <span v-if="number" class="order-number order-number-copy">
    <bdi>{{ number }}</bdi>
    <button type="button" :aria-label="l('复制订单编号', 'Copy order number') + ' ' + number"
      :title="l('复制订单编号', 'Copy order number')" @click="copyText(number, l('订单编号已复制', 'Order number copied'), $event)">
      <span aria-hidden="true"></span>
    </button>
  </span>
</template>

<style scoped>
.order-number-copy { display: inline-flex; max-width: 100%; align-items: center; gap: 2px; vertical-align: middle; }
.order-number-copy bdi { min-width: 0; user-select: text; }
.order-number-copy button { display: inline-grid; flex: none; min-width: 36px; min-height: 32px; place-items: center; border: 0; border-radius: 6px; background: transparent; color: inherit; cursor: pointer; }
.order-number-copy button:hover { background: var(--summary-surface); }
.order-number-copy button span { position: relative; width: 11px; height: 12px; border: 1px solid currentColor; border-radius: 2px; }
.order-number-copy button span::before { position: absolute; top: -4px; left: -4px; width: 10px; height: 11px; border-top: 1px solid currentColor; border-left: 1px solid currentColor; border-radius: 2px; content: ''; }
</style>
