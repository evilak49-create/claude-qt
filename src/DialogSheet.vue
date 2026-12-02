<script setup>
import { onMounted, ref } from 'vue'
import AppIcon from './AppIcon.vue'
import { demo } from './demo-platform.js'

defineProps({ title: { type: String, required: true } })
const emit = defineEmits(['close'])
const dialog = ref(null)
onMounted(() => dialog.value.showModal())
</script>

<template>
  <dialog ref="dialog" class="sheet" :aria-label="title" @click.self="dialog.close()" @close="emit('close')">
    <div class="sheet-body">
      <header class="sheet-header">
        <h2>{{ title }}</h2>
        <button class="sheet-close" type="button" :aria-label="demo.t('close')" @click="dialog.close()"><AppIcon name="close" /></button>
      </header>
      <slot />
    </div>
  </dialog>
</template>
