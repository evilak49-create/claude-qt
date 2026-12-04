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

const { route, go, l, local, t, money, state, balance, locale, inviteUrl, copyText, notify, passwordDigest, signOut } = demo
const accountLinks = [
  { id: 'payout-account', icon: 'wallet', tone: 'lime', label: ['收款账户', 'Payout account'] },
  { id: 'ledger', icon: 'book', tone: 'blue', label: ['资金明细', 'Balance history'] },
  { id: 'rental-records', icon: 'game', tone: 'gold', label: ['出租记录', 'Rental records'] },
  { id: 'investment-records', icon: 'trend', tone: 'purple', label: ['投资记录', 'Investment records'] },
]
const settingsLinks = [
  { id: 'security', icon: 'shield', tone: 'green', label: ['安全中心', 'Security center'] },
  { id: 'help', icon: 'info', tone: 'blue', label: ['帮助中心', 'Help center'] },
  { id: 'about', icon: 'info', tone: 'purple', label: ['关于我们', 'About us'] },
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
const photo = computed(() => live ? assetUrl(server.profile?.avatar_url) : state.avatarUrl)
const profileAccount = computed(() => live ? server.profile?.phone ?? '—' : member.account)
const profileInitial = computed(() => profileAccount.value.match(/[\p{L}\p{N}]/u)?.[0].toLocaleUpperCase() ?? '')
const balanceHidden = ref(sessionStorage.getItem('rental-balance-hidden') === '1')
const balanceParts = computed(() => money(balance.value).split('.'))
function toggleBalance() {
  balanceHidden.value = !balanceHidden.value
  sessionStorage.setItem('rental-balance-hidden', balanceHidden.value ? '1' : '0')
}
const avatarOpen = ref(false)
const avatarInput = ref(null)
const avatarDraft = ref(null)
const avatarPreview = ref('')
const avatarError = ref('')
const preparingAvatar = ref(false)
const savingAvatar = ref(false)
const avatarFormats = ['image/jpeg', 'image/png', 'image/webp']
let poll
onMounted(() => {
  if (live && route.value.name === 'about' && locale.value !== 'zh-CN') poll = setInterval(remote.reload, 12000)
})
onUnmounted(() => {
  clearInterval(poll)
  closeAvatar()
})

function closeAvatar() {
  avatarOpen.value = false
  if (avatarPreview.value) URL.revokeObjectURL(avatarPreview.value)
  avatarPreview.value = ''
  avatarDraft.value = null
  avatarError.value = ''
}

async function prepareAvatar(event) {
  const input = event.target
  const [file] = input.files
  input.value = ''
  if (!file) return
  if (file.type && !avatarFormats.includes(file.type)) {
    avatarError.value = l('请选择 JPG、PNG 或 WebP 图片。', 'Choose a JPG, PNG or WebP image.')
    return
  }
  avatarError.value = ''
  preparingAvatar.value = true
  const source = URL.createObjectURL(file)
  try {
    const image = new Image()
    image.src = source
    await image.decode()
    const crop = Math.min(image.naturalWidth, image.naturalHeight)
    const size = Math.min(crop, 512)
    const canvas = document.createElement('canvas')
    canvas.width = size
    canvas.height = size
    const context = canvas.getContext('2d')
    context.drawImage(image, Math.floor((image.naturalWidth - crop) / 2), Math.floor((image.naturalHeight - crop) / 2), crop, crop, 0, 0, size, size)
    const blob = await new Promise((resolve) => canvas.toBlob(resolve, 'image/webp', 0.9))
    if (!blob) throw new Error('Image encoding failed')
    if (!avatarOpen.value || avatarInput.value !== input) return
    if (avatarPreview.value) URL.revokeObjectURL(avatarPreview.value)
    avatarDraft.value = blob
    avatarPreview.value = URL.createObjectURL(blob)
  } catch {
    if (avatarInput.value === input) avatarError.value = l('无法读取这张图片，请重新选择。', 'Could not read this image. Choose another one.')
  } finally {
    URL.revokeObjectURL(source)
    preparingAvatar.value = false
  }
}

function avatarDataUrl(blob) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(reader.result)
    reader.onerror = () => reject(reader.error)
    reader.readAsDataURL(blob)
  })
}

async function saveAvatar(reset = false) {
  if (savingAvatar.value || preparingAvatar.value || (!reset && !avatarDraft.value)) return
  savingAvatar.value = true
  avatarError.value = ''
  try {
    if (live) {
      const memberId = server.profile?.id
      const body = reset ? undefined : new FormData()
      if (body) body.append('avatar', avatarDraft.value, avatarDraft.value.type === 'image/webp' ? 'avatar.webp' : 'avatar.png')
      const result = await api('me/avatar', { method: reset ? 'DELETE' : 'POST', body })
      if (server.profile && server.profile.id === memberId) server.profile.avatar_url = result.avatar_url
    } else {
      state.avatarUrl = reset ? null : await avatarDataUrl(avatarDraft.value)
    }
    closeAvatar()
    notify(reset ? l('已恢复默认头像', 'Default avatar restored') : l('头像已更新', 'Avatar updated'))
  } catch (failure) {
    avatarError.value = live && failure.status === 422 ? failure.message : l('头像保存失败，请重试。', 'Could not save your avatar. Try again.')
  } finally {
    savingAvatar.value = false
  }
}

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
    if (![member.account, 'rental-demo'].includes(account.value.trim()) || !await matchesPassword(current.value)) {
      error.value = l('本地测试账号或密码不正确', 'Incorrect local test username or password')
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
  <section class="page-stack" :class="{ 'profile-page': route.name === 'profile' }">
    <template v-if="route.name === 'profile'">
      <PageTitle class="profile-toolbar" :title="t('profile')" root>
        <AppearanceButton />
        <button class="toolbar-icon" type="button" :aria-label="t('support')" :title="t('support')" @click="go('support')">
          <AppIcon name="headset" />
        </button>
      </PageTitle>
      <LoadState v-if="live" :busy="remote.busy.value && !server.profile" :error="remote.error.value" @retry="remote.reload" />

      <section class="profile-overview" :aria-label="l('账户概览', 'Account overview')">
        <div class="profile-member">
          <button class="profile-avatar" type="button" :disabled="live && !server.profile" aria-haspopup="dialog" :aria-label="l('更换头像', 'Change avatar')" @click="avatarOpen = true">
            <img v-if="photo" class="app-icon profile-avatar-photo" :src="photo" alt="" />
            <span v-else-if="profileInitial" class="profile-avatar-initial" aria-hidden="true">{{ profileInitial }}</span>
            <AppIcon v-else name="user" />
            <span class="profile-avatar-edit" aria-hidden="true"><AppIcon name="avatar-edit" /></span>
          </button>
          <div class="profile-member-info">
            <p>{{ l('会员账号', 'Member account') }}</p>
            <strong>{{ profileAccount }}</strong>
          </div>
          <button
            class="profile-invite"
            type="button"
            :disabled="!inviteUrl"
            :aria-label="l('复制邀请链接', 'Copy invite link')"
            @click="copyText(inviteUrl, l('邀请链接已复制', 'Invite link copied'))"
          >
            <AppIcon name="copy-address" />
            {{ l('复制邀请', 'Copy invite') }}
          </button>
        </div>

        <section class="profile-wallet" :aria-labelledby="profile-wallet-heading">
          <div class="profile-wallet-header">
            <dl>
              <dt>
                <span id="profile-wallet-heading">{{ t('balance') }}</span>
                <button class="profile-balance-toggle" type="button" :aria-pressed="balanceHidden"
                  :aria-label="balanceHidden ? l('显示余额', 'Show balance') : l('隐藏余额', 'Hide balance')" @click="toggleBalance">
                  <AppIcon :name="balanceHidden ? 'balance-hidden' : 'balance-visible'" />
                </button>
              </dt>
              <dd v-if="balanceHidden" class="profile-balance-masked">
                <span aria-hidden="true">••••••</span>
                <span class="visually-hidden">{{ l('余额已隐藏', 'Balance hidden') }}</span>
              </dd>
              <dd v-else-if="!live || server.profile">
                <bdi class="profile-balance-figure" dir="ltr"><span class="profile-balance-currency">$</span><span>{{ balanceParts[0].slice(1) }}</span><span class="profile-balance-fraction">.{{ balanceParts[1] }}</span></bdi>
                <small>USD</small>
              </dd>
              <dd v-else>—</dd>
            </dl>
          </div>
          <div class="profile-wallet-actions">
            <button class="button button-primary" type="button" @click="go('deposit')"><AppIcon name="deposit" />{{ t('deposit') }}</button>
            <button class="button button-secondary" type="button" @click="go('withdraw')"><AppIcon name="withdraw" />{{ t('withdraw') }}</button>
          </div>
        </section>
      </section>

      <DialogSheet v-if="avatarOpen" class="profile-avatar-sheet" :title="l('更换头像', 'Change avatar')" :dismissible="!savingAvatar" @close="closeAvatar">
        <div class="profile-avatar-preview">
          <img v-if="avatarPreview || photo" :src="avatarPreview || photo" :alt="l('头像预览', 'Avatar preview')" />
          <span v-else-if="profileInitial" class="profile-avatar-initial" aria-hidden="true">{{ profileInitial }}</span>
          <AppIcon v-else name="user" />
        </div>
        <input ref="avatarInput" type="file" :accept="avatarFormats.join(',')" hidden @change="prepareAvatar" />
        <button class="button button-secondary full" type="button" :disabled="preparingAvatar || savingAvatar" @click="avatarInput.click()">
          {{ preparingAvatar ? l('正在处理图片…', 'Preparing image…') : l('选择图片', 'Choose image') }}
        </button>
        <p v-if="avatarError" class="sheet-message danger" role="alert">{{ avatarError }}</p>
        <button class="button button-primary full" type="button" :disabled="!avatarDraft || preparingAvatar || savingAvatar" @click="saveAvatar()">
          {{ savingAvatar ? l('保存中…', 'Saving…') : l('保存头像', 'Save avatar') }}
        </button>
        <button v-if="photo" class="text-button profile-avatar-reset" type="button" :disabled="preparingAvatar || savingAvatar" @click="saveAvatar(true)">
          {{ l('恢复默认头像', 'Restore default avatar') }}
        </button>
      </DialogSheet>

      <section class="profile-section" aria-labelledby="profile-records-heading">
        <h2 id="profile-records-heading">{{ l('资金与记录', 'Funds and records') }}</h2>
        <div class="profile-shortcuts">
          <button v-for="item in accountLinks" :key="item.id" class="profile-shortcut" type="button" @click="go(item.id)">
            <span class="profile-menu-icon" :data-tone="item.tone"><AppIcon :name="item.icon" /></span>
            <span>{{ local(item.label) }}</span>
          </button>
        </div>
      </section>

      <section class="profile-section" aria-labelledby="profile-settings-heading">
        <h2 id="profile-settings-heading">{{ l('账户与支持', 'Account and support') }}</h2>
        <div class="profile-settings">
          <button v-for="item in settingsLinks" :key="item.id" class="profile-setting" type="button" @click="go(item.id)">
            <span class="profile-menu-icon" :data-tone="item.tone"><AppIcon :name="item.icon" /></span>
            <span>{{ local(item.label) }}</span>
            <AppIcon name="chevron" class="profile-menu-arrow" />
          </button>
        </div>
      </section>

      <button class="button button-secondary full profile-sign-out" type="button" @click="error = ''; loggingOut = true">
        {{ l('退出账号', 'Sign out') }}
      </button>
      <DialogSheet v-if="loggingOut" :title="l('退出账号', 'Sign out')" :dismissible="!pending" @close="loggingOut = false">
        <p>{{ l('确定要退出当前账号吗？', 'Sign out of this account?') }}</p>
        <p v-if="error" class="inline-message danger" role="alert">{{ error }}</p>
        <div class="action-row">
          <button class="button button-secondary" type="button" :disabled="pending" @click="loggingOut = false">{{ l('取消', 'Cancel') }}</button>
          <button class="button button-primary" type="button" :disabled="pending" @click="logout">{{ l('确认退出', 'Sign out') }}</button>
        </div>
      </DialogSheet>
    </template>
    <template v-else-if="route.name === 'about'">
      <PageTitle :title="l('关于我们', 'About us')" fallback="profile" />
      <LoadState v-if="live" :busy="remote.busy.value && !remote.data.value" :error="remote.error.value" @retry="remote.reload" />
      <section v-if="!live || remote.data.value" class="detail-document">
        <header class="detail-banner">
          <span class="detail-icon"><AppIcon name="logo" /></span>
          <h2>{{ t('brand') }}</h2>
        </header>
        <p class="content-copy detail-article-copy">{{ live ? remote.data.value.text : l('租赁网为会员提供账号出租、投资和收益明细。出租项目按月签约，审核通过后按天结算租金。', 'RentHub gives members an overview of account rentals, investments and earnings. Rental projects use monthly contracts with daily payouts after approval.') }}</p>
      </section>
    </template>
    <template v-else-if="route.name === 'security'">
      <PageTitle :title="l('安全中心', 'Security center')" fallback="profile" />
      <section class="detail-panel detail-link-list">
        <button class="menu-link" type="button" @click="go('password')">
          <span class="detail-icon"><AppIcon name="shield" /></span><span>{{ l('修改密码', 'Change password') }}</span><AppIcon name="chevron" />
        </button>
        <button class="menu-link" type="button" @click="clearCache">
          <span class="detail-icon"><AppIcon name="layers" /></span><span>{{ l('清理缓存', 'Clear cache') }}</span><AppIcon name="chevron" />
        </button>
      </section>
    </template>
    <template v-else-if="route.name === 'password'">
      <PageTitle :title="l('修改密码', 'Change password')" fallback="security" />
      <form class="detail-form form-stack" @submit.prevent="changePassword">
        <p v-if="!live && !state.passwordDigest" class="small muted">{{ l('初始测试密码', 'Initial test password') }} <strong>{{ defaultPassword }}</strong></p>
        <label>{{ l('当前密码', 'Current password') }}<input v-model="current" type="password" autocomplete="current-password" required /></label>
        <label>{{ l('新密码', 'New password') }}<input v-model="newPassword" type="password" autocomplete="new-password" required /></label>
        <label>{{ l('确认新密码', 'Confirm new password') }}<input v-model="confirmation" type="password" autocomplete="new-password" required /></label>
        <p v-if="error" class="inline-message danger" role="alert">{{ error }}</p>
        <button class="button button-primary" :disabled="pending">{{ l('保存', 'Save') }}</button>
      </form>
    </template>
    <template v-else>
      <PageTitle :title="route.name === 'register' ? l('注册租赁网', 'Create your RentHub account') : l('登录租赁网', 'Sign in to RentHub')" root />
      <div class="detail-banner">
        <span class="detail-icon"><AppIcon name="logo" /></span>
        <strong>{{ t('brand') }}</strong>
      </div>
      <form class="detail-form form-stack" @submit.prevent="login">
        <p v-if="!live" class="inline-message">{{ l('请使用本地测试账号登录。', 'Sign in with your local test account.') }} <strong v-if="!state.passwordDigest">{{ defaultPassword }}</strong></p>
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

<style src="./profile.css"></style>
