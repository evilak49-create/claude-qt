<script setup>
import { computed, ref } from 'vue'
import AppIcon from './AppIcon.vue'
import DialogSheet from './DialogSheet.vue'
import LoadState from './LoadState.vue'
import logo from './assets/google-app-password.png'
import { demo } from './demo-platform.js'
import { api, useRemote } from './member-api.js'

const { l, locale, t } = demo
const open = ref(false)
const article = useRemote(
  () => open.value ? locale.value : null,
  (language) => api('help/articles/google-app-password', { query: { language }, anonymous: true }),
)
const title = computed(() => article.data.value?.title?.text || t('help'))
</script>

<template>
  <button type="button" class="google-guide-card" aria-haspopup="dialog" :aria-expanded="open" @click="open = true">
    <span class="google-guide-logo"><img :src="logo" width="18" height="18" alt=""></span>
    <span class="google-guide-label">
      <strong>{{ l('如何获取 Google 应用专用密码', 'How to get a Google app password') }}</strong>
      <small>{{ l('查看开启两步验证并生成密码的步骤', 'See how to turn on 2-Step Verification and generate a password') }}</small>
    </span>
    <AppIcon name="chevron" />
  </button>

  <DialogSheet v-if="open" class="google-guide-sheet" :title="title" @close="open = false">
    <template #heading>
      <span class="google-guide-heading">
        <span class="google-guide-logo"><img :src="logo" width="20" height="20" alt=""></span>
        <strong>{{ title }}</strong>
      </span>
    </template>

    <LoadState v-if="article.busy.value || article.error.value" :busy="article.busy.value" :error="article.error.value" @retry="article.reload" />
    <div v-else-if="article.data.value?.body_html" class="article-rich-body google-guide-content" v-html="article.data.value.body_html"></div>
    <a class="button button-primary full" href="https://myaccount.google.com/apppasswords" target="_blank" rel="noopener noreferrer">
      {{ l('打开 Google 应用专用密码页', 'Open Google App passwords') }} <span aria-hidden="true">↗</span>
    </a>
  </DialogSheet>
</template>

<style scoped>
.google-guide-card {
  display: grid;
  grid-template-columns: auto minmax(0, 1fr) auto;
  align-items: center;
  gap: 10px;
  min-height: 58px;
  padding: 10px 12px;
  background: var(--subtle);
  color: inherit;
  border: 1px solid var(--line);
  border-radius: 14px;
  text-align: start;
}
.google-guide-card > .app-icon { width: 16px; height: 16px; filter: var(--control-icon-filter); }
.google-guide-logo { display: grid; place-items: center; width: 34px; height: 34px; border-radius: 10px; background: #fff; }
.google-guide-label strong { display: block; font-size: 13px; font-weight: 700; }
.google-guide-label small { display: block; margin-block-start: 2px; color: var(--muted); font-size: 12px; font-weight: 400; }
.google-guide-heading { display: flex; align-items: center; gap: 10px; font-size: 16px; line-height: 1.35; }
.google-guide-heading strong { display: block; text-wrap: balance; }
.google-guide-heading .google-guide-logo { flex: 0 0 38px; height: 38px; }
.google-guide-content { margin-block: 12px; }
.google-guide-sheet .button { min-height: 44px; gap: 6px; text-decoration: none; }
@media (prefers-reduced-motion: no-preference) {
  .google-guide-sheet[open] { animation: google-guide-open 200ms ease-out both; }
}
@keyframes google-guide-open { from { transform: translateY(100%); } to { transform: translateY(0); } }
</style>
