<script setup>
import { ref } from 'vue'
import AppIcon from './AppIcon.vue'
import DialogSheet from './DialogSheet.vue'
import logo from './assets/google-app-password.png'
import { demo } from './demo-platform.js'

const { l } = demo
const open = ref(false)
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

  <DialogSheet v-if="open" class="google-guide-sheet" :title="l('获取 Google 应用专用密码', 'Get a Google app password')" @close="open = false">
    <template #heading>
      <span class="google-guide-heading">
        <span class="google-guide-logo"><img :src="logo" width="20" height="20" alt=""></span>
        <span>
          <strong>{{ l('获取 Google 应用专用密码', 'Get a Google app password') }}</strong>
          <small>{{ l('需先开启两步验证才能生成', 'Turn on 2-Step Verification first') }}</small>
        </span>
      </span>
    </template>

    <ol class="google-guide-steps">
      <li>{{ l('登录 Google 账号，在「安全性」中开启两步验证。', 'Sign in to your Google Account and turn on 2-Step Verification under Security.') }}</li>
      <li>{{ l('搜索「应用专用密码」，打开管理页面。', 'Search for “App passwords” and open the management page.') }}</li>
      <li>{{ l('填写一个名称，例如「租赁网」，然后点击「创建」。', 'Enter a name, such as “Rental”, then select Create.') }}</li>
      <li>{{ l('复制生成的 16 位密码，关闭教程后粘贴到应用专用密码栏。', 'Copy the 16-character password, close this guide, and paste it into the App password field.') }}</li>
    </ol>
    <p class="google-guide-note">
      <AppIcon name="info" />
      {{ l('应用专用密码可以随时在 Google 账号中撤销。请保管好你的 Google 登录密码。', 'You can revoke the app password in your Google Account. Keep your Google sign-in password private.') }}
    </p>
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
.google-guide-label small, .google-guide-heading small { display: block; margin-block-start: 2px; color: var(--muted); font-size: 12px; font-weight: 400; }
.google-guide-heading { display: flex; align-items: center; gap: 10px; font-size: 16px; line-height: 1.35; }
.google-guide-heading strong { display: block; text-wrap: balance; }
.google-guide-heading .google-guide-logo { flex: 0 0 38px; height: 38px; }
.google-guide-steps { display: grid; gap: 8px; margin: 12px 0; padding: 0; list-style: none; counter-reset: google-step; }
.google-guide-steps li { display: grid; grid-template-columns: 26px minmax(0, 1fr); align-items: start; gap: 10px; counter-increment: google-step; font-size: 13px; line-height: 1.65; }
.google-guide-steps li::before { content: counter(google-step); display: grid; place-items: center; height: 26px; border-radius: 50%; background: var(--selected-surface); color: var(--accent-text); font-size: 12px; font-weight: 700; }
.google-guide-note { display: flex; align-items: start; gap: 7px; color: var(--muted); font-size: 12px; line-height: 1.55; }
.google-guide-note .app-icon { flex: none; width: 14px; height: 14px; margin-block-start: 2px; filter: var(--control-icon-filter); }
.google-guide-sheet .button { min-height: 44px; gap: 6px; text-decoration: none; }
@media (prefers-reduced-motion: no-preference) {
  .google-guide-sheet[open] { animation: google-guide-open 200ms ease-out both; }
}
@keyframes google-guide-open { from { transform: translateY(100%); } to { transform: translateY(0); } }
</style>
