<script setup>
import { onMounted, ref } from 'vue'
import AppIcon from './AppIcon.vue'
import CopyToast from './CopyToast.vue'
import { demo } from './demo-platform.js'

const props = defineProps({
  title: { type: String, required: true },
  dismissible: { type: Boolean, default: true },
})
const emit = defineEmits(['close'])
const dialog = ref(null)
onMounted(() => dialog.value.showModal())

function close() {
  if (props.dismissible) dialog.value.close()
}

function cancel(event) {
  if (!props.dismissible) event.preventDefault()
}
</script>

<template>
  <dialog ref="dialog" class="sheet" :aria-label="title" @click.self="close" @cancel="cancel" @close="emit('close')">
    <div class="sheet-body">
      <header class="sheet-header">
        <h2><slot name="heading">{{ title }}</slot></h2>
        <button class="sheet-close" type="button" :aria-label="demo.t('close')" :disabled="!dismissible" @click="close"><AppIcon name="close" /></button>
      </header>
      <slot :close="close" />
    </div>
    <CopyToast v-if="dialog" :target="dialog" />
  </dialog>
</template>
