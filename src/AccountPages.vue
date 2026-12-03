<script setup>
import { computed, onMounted, onUnmounted, ref } from 'vue'
import AppIcon from './AppIcon.vue'
import AppearanceButton from './AppearanceButton.vue'
import DialogSheet from './DialogSheet.vue'
import PageTitle from './PageTitle.vue'
import LoadState from './LoadState.vue'
import { member } from './demo-data.js'
import { demo } from './demo-platform.js'
import { api, assetUrl, authenticate, endSession, live, server, useRemote } from './member-api.js'

const { route, go, l, t, money, state, balance, locale, inviteUrl, copyText, notify, passwordDigest, signOut } = demo
const groups = [
  [['payout-account', '收款账户', 'Payout account'], ['ledger', '资金明细', 'Balance history']],
  [['rental-records', '出租记录', 'Rental records'], ['investment-records', '投资记录', 'Investment records']],
  [['help', '帮助中心', 'Help center'], ['about', '关于我们', 'About us'], ['security', '安全中心', 'Security center']],
]
const loggingOut = ref(false)
const error = ref('')
const pending = ref(false)
const account = ref(live ? '' : member.account)
const current = ref('')
const newPassword = ref('')
const confirmation = ref('')
const invite = ref(new URLSearchParams(location.search).get('invite') || '')
const afterAuth = computed(() => route.value.id === 'support' ? 'support' : 'home')
const defaultPassword = 'RentDemo123!'
const remote = useRemote(() => ['profile', 'about'].includes(route.value.name) ? locale.value : null, async (language) => {
  if (route.value.name === 'about') return (await api('content', { query: { language } })).about.body
  server.profile = await api('me')
  server.balance = server.profile.balance_cents
  return server.profile
})
const photo = computed(() => assetUrl(server.profile?.avatar_url))
let poll
onMounted(() => {
  if (live && route.value.name === 'about' && locale.value !== 'zh-CN') poll = setInterval(remote.reload, 12000)
})
onUnmounted(() => clearInterval(poll))

async function matchesPassword(password) {
  return state.passwordDigest ? await passwordDigest(password) === state.passwordDigest : password === defaultPassword
}

async function login() {
  if (pending.value) return
  pending.value = true
  error.value = ''
  try {
    if (live) {
      const registering = route.value.name === 'register'
      await authenticate(registering ? 'register' : 'login', registering
        ? { phone: account.value.trim(), password: current.value, password_confirmation: confirmation.value, invite_code: invite.value.trim() || undefined }
        : { phone: account.value.trim(), password: current.value })
      go(afterAuth.value, '', true)
      return
    }
    if (account.value.trim() !== member.account || !await matchesPassword(current.value)) {
      error.value = l('演示账号或密码不正确', 'Incorrect demo username or password')
      return
    }
    state.signedIn = true
    go('home', '', true)
  } catch (failure) {
    error.value = live ? failure.message : l('登录失败，请重试', 'Sign-in failed. Try again.')
  } finally { pending.value = false }
}

async function changePassword() {
  if (pending.value) return
  error.value = ''
  if (newPassword.value !== confirmation.value) {
    error.value = l('两次输入的新密码不一致', 'The new passwords do not match')
    return
  }
  if (newPassword.value.length < 8) {
    error.value = l('新密码至少需要 8 位', 'Use at least eight characters')
    return
  }
  pending.value = true
  try {
    if (live) {
      await api('me/password', { method: 'PUT', body: { current_password: current.value, password: newPassword.value, password_confirmation: confirmation.value } })
      endSession()
      go('login', '', true)
      notify(l('密码已修改，请重新登录', 'Password updated. Sign in again.'))
      return
    }
    if (!await matchesPassword(current.value)) {
      error.value = l('当前密码不正确', 'Incorrect current password')
      return
    }
    state.passwordDigest = await passwordDigest(newPassword.value)
    signOut()
    notify(l('密码已修改，请重新登录', 'Password updated. Sign in again.'))
  } catch (failure) {
    error.value = live ? failure.message : l('保存失败，请重试', 'Could not save. Try again.')
  } finally { pending.value = false }
}

async function logout() {
  if (!live) { signOut(); return }
  if (pending.value) return
  pending.value = true
  error.value = ''
  try {
    await api('auth/logout', { method: 'POST' })
    endSession()
    go('login', '', true)
  } catch (failure) {
    error.value = failure.message
  } finally { pending.value = false }
}

async function clearCache() {
  try {
    if ('caches' in window) {
      const names = (await caches.keys()).filter((name) => name.startsWith('rental-'))
      await Promise.all(names.map((name) => caches.delete(name)))
    }
    notify(l('缓存已清理', 'Cache cleared'))
  } catch {
    notify(l('清理失败，请重试', 'Could not clear cache. Try again.'))
  }
}
</script>

<template>
  <section class="page-stack">
    <template v-if="route.name === 'profile'">
      <PageTitle :title="t('profile')" root />
      <LoadState v-if="live" :busy="remote.busy.value && !server.profile" :error="remote.error.value" @retry="remote.reload" />
      <section class="panel-card member-head">
        <img v-if="photo" class="app-icon" :src="photo" alt="" /><AppIcon v-else name="user" /><div><p class="small muted">{{ l('会员账号', 'Member account') }}</p><strong>{{ live ? server.profile?.phone ?? '—' : member.account }}</strong></div>
        <button class="profile-copy" type="button" :disabled="!inviteUrl" :aria-label="l('复制邀请链接', 'Copy invite link')" @click="copyText(inviteUrl, l('邀请链接已复制', 'Invite link copied'))"><AppIcon name="layers" /></button>
      </section>
      <section class="panel-card">
        <p class="small muted">{{ t('balance') }}</p><strong class="big-number">{{ live && !server.profile ? '—' : money(balance) }} <small class="small muted">USD</small></strong>
        <div class="action-row"><button class="button button-primary" @click="go('deposit')">{{ t('deposit') }}</button><button class="button button-secondary" @click="go('withdraw')">{{ t('withdraw') }}</button></div>
      </section>
      <section v-for="(group, number) in groups" :key="number" class="panel-card menu-list">
        <button v-for="[id, zh, en] in group" :key="id" class="menu-link" @click="go(id)">{{ l(zh, en) }}<AppIcon name="chevron" /></button>
      </section>
      <section class="panel-card menu-list">
        <AppearanceButton menu />
      </section>
      <button class="button button-secondary full" @click="loggingOut = true">{{ l('退出账号', 'Sign out') }}</button>
      <DialogSheet v-if="loggingOut" :title="l('退出账号', 'Sign out')" @close="loggingOut = false">
        <p>{{ l('确定要退出当前账号吗？', 'Sign out of this account?') }}</p>
        <p v-if="error" class="inline-message danger" role="alert">{{ error }}</p>
        <div class="action-row"><button class="button button-secondary" @click="loggingOut = false">{{ l('取消', 'Cancel') }}</button><button class="button button-primary" :disabled="pending" @click="logout">{{ l('确认退出', 'Sign out') }}</button></div>
      </DialogSheet>
    </template>
    <template v-else-if="route.name === 'about'">
      <PageTitle :title="l('关于我们', 'About us')" fallback="profile" />
      <LoadState v-if="live" :busy="remote.busy.value && !remote.data.value" :error="remote.error.value" @retry="remote.reload" />
      <section v-if="!live || remote.data.value" class="panel-card">
        <h2>{{ t('brand') }}</h2>
        <p class="content-copy">{{ live ? remote.data.value.text : l('租赁网为会员提供账号出租、投资和收益明细。出租项目按月签约，审核通过后按天结算租金。', 'RentHub gives members an overview of account rentals, investments and earnings. Rental projects use monthly contracts with daily payouts after approval.') }}</p>
      </section>
    </template>
    <template v-else-if="route.name === 'security'">
      <PageTitle :title="l('安全中心', 'Security center')" fallback="profile" />
      <section class="panel-card menu-list">
        <button class="menu-link" @click="go('password')">{{ l('修改密码', 'Change password') }}<AppIcon name="chevron" /></button>
        <button class="menu-link" @click="clearCache">{{ l('清理缓存', 'Clear cache') }}<AppIcon name="chevron" /></button>
      </section>
    </template>
    <template v-else-if="route.name === 'password'">
      <PageTitle :title="l('修改密码', 'Change password')" fallback="security" />
      <form class="panel-card form-stack" @submit.prevent="changePassword">
        <p v-if="!live && !state.passwordDigest" class="small muted">{{ l('演示初始密码', 'Initial demo password') }} <strong>{{ defaultPassword }}</strong></p>
        <label>{{ l('当前密码', 'Current password') }}<input v-model="current" type="password" autocomplete="current-password" required /></label>
        <label>{{ l('新密码', 'New password') }}<input v-model="newPassword" type="password" autocomplete="new-password" required /></label>
        <label>{{ l('确认新密码', 'Confirm new password') }}<input v-model="confirmation" type="password" autocomplete="new-password" required /></label>
        <p v-if="error" class="inline-message danger" role="alert">{{ error }}</p>
        <button class="button button-primary" :disabled="pending">{{ l('保存', 'Save') }}</button>
      </form>
    </template>
    <template v-else>
      <PageTitle :title="route.name === 'register' ? l('注册租赁网', 'Create your RentHub account') : l('登录租赁网', 'Sign in to RentHub')" root />
      <form class="panel-card form-stack" @submit.prevent="login">
        <p v-if="!live" class="inline-message">{{ l('本地演示账号。请使用演示凭据。', 'Local demo account. Use your demo credentials.') }} <strong v-if="!state.passwordDigest">{{ defaultPassword }}</strong></p>
        <label>{{ live ? l('手机号（含区号）', 'Phone number with country code') : l('会员账号', 'Member account') }}<input v-model="account" :inputmode="live ? 'tel' : 'text'" autocomplete="username" required /></label>
        <label>{{ l('密码', 'Password') }}<input v-model="current" type="password" :autocomplete="route.name === 'register' ? 'new-password' : 'current-password'" required /></label>
        <template v-if="route.name === 'register'">
          <label>{{ l('确认密码', 'Confirm password') }}<input v-model="confirmation" type="password" autocomplete="new-password" required /></label>
          <label>{{ l('邀请码（选填）', 'Invite code (optional)') }}<input v-model="invite" maxlength="24" autocomplete="off" /></label>
        </template>
        <p v-if="error" class="inline-message danger" role="alert">{{ error }}</p>
        <button class="button button-primary" :disabled="pending">{{ route.name === 'register' ? l('注册', 'Register') : l('登录', 'Sign in') }}</button>
      </form>
      <button v-if="live" class="text-button" @click="go(route.name === 'register' ? 'login' : 'register', afterAuth === 'support' ? 'support' : '')">{{ route.name === 'register' ? l('已有账号，去登录', 'Sign in to an existing account') : l('注册新账号', 'Create an account') }}</button>
    </template>
  </section>
</template>
