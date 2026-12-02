<script setup>
import { demo } from './demo-platform.js'

defineProps({ busy: Boolean, error: String })
defineEmits(['retry'])
</script>

<template>
  <p v-if="busy" class="inline-message" role="status">{{ demo.l('正在加载…', 'Loading…') }}</p>
  <div v-else-if="error" class="inline-message danger" role="alert">
    {{ error }} <button class="text-button" type="button" @click="$emit('retry')">{{ demo.l('重试', 'Retry') }}</button>
  </div>
</template>
