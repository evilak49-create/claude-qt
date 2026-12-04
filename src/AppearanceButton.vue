<script setup>
import { computed, ref } from 'vue'
import AppIcon from './AppIcon.vue'
import DialogSheet from './DialogSheet.vue'
import { demo } from './demo-platform.js'
import { appearance } from './theme.js'

const { l } = demo
const open = ref(false)
const modes = [
  ['system', '跟随系统', 'System'],
  ['light', '浅色', 'Light'],
  ['dark', '深色', 'Dark'],
]
const labels = computed(() => Object.fromEntries(modes.map(([mode, zh, en]) => [mode, l(zh, en)])))
</script>

<template>
  <button class="toolbar-icon" type="button" :aria-label="l('外观', 'Appearance')" :title="l('外观', 'Appearance')" aria-haspopup="dialog" @click="open = true">
    <AppIcon name="appearance" />
  </button>

  <DialogSheet v-if="open" :title="l('外观', 'Appearance')" @close="open = false">
    <fieldset class="appearance-options">
      <legend class="visually-hidden">{{ l('选择显示模式', 'Choose display mode') }}</legend>
      <label v-for="[mode] in modes" :key="mode" class="appearance-option">
        <span>{{ labels[mode] }}</span>
        <input v-model="appearance" type="radio" name="rental-appearance" :value="mode" />
      </label>
    </fieldset>
  </DialogSheet>
</template>
