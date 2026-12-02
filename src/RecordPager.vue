<script setup>
import { demo } from './demo-platform.js'

defineProps({ page: Number, totalPages: Number, busy: Boolean })
defineEmits(['change'])
</script>

<template>
  <nav v-if="totalPages > 1" class="row-between" :aria-label="demo.l('分页', 'Pagination')">
    <button class="button button-secondary" :disabled="page <= 1 || busy" @click="$emit('change', page - 1)">{{ demo.l('上一页', 'Previous') }}</button>
    <span class="small muted">{{ page }} / {{ totalPages }}</span>
    <button class="button button-secondary" :disabled="page >= totalPages || busy" @click="$emit('change', page + 1)">{{ demo.l('下一页', 'Next') }}</button>
  </nav>
</template>
