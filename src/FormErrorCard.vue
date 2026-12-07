<script setup>
defineProps({
  title: { type: String, required: true },
  detail: { type: String, default: '' },
  announce: { type: Boolean, default: true },
})
</script>

<template>
  <div class="form-error-card">
    <span class="form-error-icon" aria-hidden="true">!</span>
    <div>
      <div :role="announce ? 'alert' : undefined">
        <strong>{{ title }}</strong>
        <p v-if="detail">{{ detail }}</p>
      </div>
      <slot />
    </div>
  </div>
</template>

<style scoped>
.form-error-card {
  display: grid;
  grid-template-columns: 18px minmax(0, 1fr);
  gap: 10px;
  padding: 12px;
  border: 1px solid color-mix(in srgb, var(--danger) 32%, var(--danger-surface));
  border-radius: 13px;
  background: color-mix(in srgb, var(--danger-surface) 72%, var(--surface));
  overflow-wrap: anywhere;
}
.form-error-icon {
  display: grid;
  place-items: center;
  width: 18px;
  height: 18px;
  margin-block-start: 2px;
  border: 1.5px solid currentColor;
  border-radius: 50%;
  color: var(--danger);
  font-size: 12px;
  font-weight: 750;
  line-height: 1;
}
.form-error-card strong { display: block; color: var(--danger); font-size: 14px; }
.form-error-card p { margin-block-start: 3px; color: var(--muted); font-size: 13px; line-height: 1.5; }
</style>
