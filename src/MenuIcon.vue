<script setup>
defineProps({ name: { type: String, required: true } })

const images = import.meta.glob('./assets/menu-icons/*.png', {
  eager: true,
  import: 'default',
  query: '?url',
})
</script>

<template>
  <span class="menu-glyph" aria-hidden="true"
    :style="{ '--glyph-image': 'url(' + images['./assets/menu-icons/' + name + '.png'] + ')' }"></span>
</template>

<style scoped>
.menu-glyph {
  display: block;
  width: var(--menu-icon-size);
  height: var(--menu-icon-size);
  background: currentColor;
  -webkit-mask: var(--glyph-image) center / contain no-repeat;
  mask: var(--glyph-image) center / contain no-repeat;
}
</style>

<style>
.menu-icon-tile[data-tone] {
  --menu-icon-size: 18px;
  background: color-mix(in srgb, var(--menu-glyph-tone) 12%, transparent);
  color: var(--menu-glyph-tone);
}

.menu-icon-tile[data-tone="lime"] { --menu-glyph-tone: #c6f135; --menu-glyph-light-ink: #4c7100; }
.menu-icon-tile[data-tone="blue"] { --menu-glyph-tone: #60a5fa; --menu-glyph-light-ink: #1c65b6; }
.menu-icon-tile[data-tone="gold"] { --menu-glyph-tone: #fbbf24; --menu-glyph-light-ink: #8a5700; }
.menu-icon-tile[data-tone="purple"] { --menu-glyph-tone: #c084fc; --menu-glyph-light-ink: #7e3eb5; }
.menu-icon-tile[data-tone="green"] { --menu-glyph-tone: #4ade80; --menu-glyph-light-ink: #137d3f; }
:root[data-appearance="light"] .menu-icon-tile { color: var(--menu-glyph-light-ink); }
</style>
