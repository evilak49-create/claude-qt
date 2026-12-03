<script setup>
import { inject } from 'vue'
import AppIcon from './AppIcon.vue'
import { demo } from './demo-platform.js'

const props = defineProps({ title: String, root: Boolean, fallback: { type: String, default: 'home' } })
const openLanguage = inject('openLanguage')
</script>

<template>
  <header class="page-title">
    <button v-if="!root" class="toolbar-icon back-button" type="button" :aria-label="demo.l('返回', 'Back')" @click="demo.back(props.fallback)">
      <AppIcon name="chevron" />
    </button>
    <h1>{{ title }}</h1>
    <div v-if="$slots.default || root" class="page-title-actions">
      <slot />
      <button v-if="root" class="toolbar-icon" type="button" :aria-label="demo.t('language')" @click="openLanguage">
        <AppIcon name="globe" />
      </button>
    </div>
  </header>
</template>
