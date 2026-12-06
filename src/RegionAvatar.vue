<script setup>
import { computed } from 'vue'
import portraits from './assets/member-portraits.webp'

const props = defineProps({ country: String, preset: Number, photo: String })
const flags = import.meta.glob('/node_modules/flag-icons/flags/4x3/*.svg', { eager: true, import: 'default', query: '?url' })
const flag = computed(() => {
  const code = ({ AC: 'sh-ac', TA: 'sh-ta' })[props.country] ?? props.country?.toLowerCase()
  return flags[`/node_modules/flag-icons/flags/4x3/${code}.svg`]
})
const position = computed(() => {
  const hash = [...(props.country || 'ZZ')].reduce((value, letter) => value * 31 + letter.charCodeAt(0), 0)
  const index = props.preset >= 1 && props.preset <= 16 ? props.preset - 1 : hash % 16
  return `${(index % 4) * 100 / 3}% ${Math.floor(index / 4) * 100 / 3}%`
})
</script>

<template>
  <span class="region-avatar" aria-hidden="true">
    <img v-if="photo" class="region-avatar-picture" :src="photo" alt="" />
    <span v-else class="region-avatar-picture" :style="{ backgroundImage: 'url(' + portraits + ')', backgroundPosition: position }"></span>
    <img v-if="!photo && flag" class="region-avatar-flag" :src="flag" alt="" />
  </span>
</template>

<style scoped>
.region-avatar { position: relative; display: block; width: 100%; height: 100%; }
.region-avatar-picture { display: block; width: 100%; height: 100%; border-radius: inherit; object-fit: cover; background-size: 400% 400%; }
.region-avatar-flag { position: absolute; inset-inline-start: 2px; inset-block-end: 2px; width: 31%; height: auto; border: 1px solid var(--surface); border-radius: 3px; }
</style>
