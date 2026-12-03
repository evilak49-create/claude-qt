<script setup>
import AppIcon from './AppIcon.vue'
import { demo } from './demo-platform.js'

const props = defineProps({ title: String, root: Boolean, fallback: { type: String, default: 'home' } })
</script>

<template>
  <header class="page-title">
    <button v-if="!root" class="toolbar-icon back-button" type="button" :aria-label="demo.l('返回', 'Back')" @click="demo.back(props.fallback)">
      <AppIcon name="chevron" />
    </button>
    <h1>{{ title }}</h1>
    <div v-if="$slots.default" class="page-title-actions">
      <slot />
    </div>
  </header>
</template>
