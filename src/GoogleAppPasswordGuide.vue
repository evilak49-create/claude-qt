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
      <li><span><strong>{{ l("开启两步验证。", "Turn on 2-Step Verification.") }}</strong> {{ l("登录出租申请里填写的 Gmail 账号，在「安全性与登录」中开启「两步验证」。", "Sign in with the Gmail account used in your rental application, then turn on 2-Step Verification under Security & sign-in.") }} <a href="https://myaccount.google.com/security" target="_blank" rel="noopener noreferrer">{{ l("Google 安全设置", "Google security settings") }}</a></span></li>
      <li><span><strong>{{ l("生成密码。", "Create an app password.") }}</strong> {{ l("打开应用专用密码页面，输入名称 3652AI，点击「创建」，复制生成的 16 位密码。", "Open App passwords, enter 3652AI as the name, select Create, and copy the 16-character password.") }} <a href="https://myaccount.google.com/apppasswords" target="_blank" rel="noopener noreferrer">{{ l("Google 应用专用密码", "Google App passwords") }}</a></span></li>
      <li><span><strong>{{ l("填写密码。", "Enter the password.") }}</strong> {{ l("返回出租申请，将生成的密码粘贴到 Gmail 地址下方的「应用专用密码」栏，再提交申请。", "Return to the rental application, paste the generated password into the App password field under your Gmail address, and submit.") }}</span></li>
    </ol>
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
.google-guide-steps a { text-decoration: underline; text-underline-offset: 2px; }
.google-guide-steps li::before { content: counter(google-step); display: grid; place-items: center; height: 26px; border-radius: 50%; background: var(--selected-surface); color: var(--accent-text); font-size: 12px; font-weight: 700; }
.google-guide-sheet .button { min-height: 44px; gap: 6px; text-decoration: none; }
@media (prefers-reduced-motion: no-preference) {
  .google-guide-sheet[open] { animation: google-guide-open 200ms ease-out both; }
}
@keyframes google-guide-open { from { transform: translateY(100%); } to { transform: translateY(0); } }
</style>
