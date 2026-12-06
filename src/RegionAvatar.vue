<script setup>
import { computed } from 'vue'
import AppIcon from './AppIcon.vue'
import { countryAvatarImage } from './country-avatars.js'

const props = defineProps({ country: String, preset: Number, photo: String })
const image = computed(() => countryAvatarImage(props.country))
</script>

<template>
  <span class="region-avatar" :data-country="country" aria-hidden="true">
    <img v-if="photo" class="region-avatar-picture" :src="photo" alt="" />
    <span v-else-if="image" class="region-avatar-picture" :style="{ backgroundImage: 'url(' + image + ')', backgroundPosition: preset === 2 ? 'right center' : 'left center' }"></span>
    <span v-else class="region-avatar-picture region-avatar-placeholder"><AppIcon name="user" /></span>
  </span>
</template>

<style scoped>
.region-avatar { position: relative; display: block; width: 100%; height: 100%; }
.region-avatar-picture { display: block; width: 100%; height: 100%; border-radius: inherit; object-fit: cover; background-size: 200% 100%; }
.region-avatar-placeholder { display: grid; place-items: center; background: var(--secondary-surface); }
.region-avatar-placeholder .app-icon { width: 58%; height: 58%; filter: var(--control-icon-filter); }
</style>
