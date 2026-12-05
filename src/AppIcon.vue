<script setup>
defineProps({ name: { type: String, required: true } })

const images = import.meta.glob('./assets/icons/*.webp', {
  eager: true,
  import: 'default',
  query: '?url',
})
</script>

<template>
  <img class="app-icon" :class="{ 'app-icon-chevron': name === 'chevron' }" :src="images['./assets/icons/' + name + '.webp']" width="24" height="24" alt="" aria-hidden="true" />
</template>
