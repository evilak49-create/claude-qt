<script setup>
import { computed, nextTick, onMounted, onUnmounted, reactive, ref, watch } from 'vue'
import AppIcon from './AppIcon.vue'
import AppearanceButton from './AppearanceButton.vue'
import DialogSheet from './DialogSheet.vue'
import PageTitle from './PageTitle.vue'
import LoadState from './LoadState.vue'
import MenuIcon from './MenuIcon.vue'
import { member } from './demo-data.js'
import { demo } from './demo-platform.js'
import { api, assetUrl, endSession, live, server, useRemote } from './member-api.js'

const emit = defineEmits(['passwordUpdated'])
const { route, go, back, l, local, t, money, state, balance, locale, inviteUrl, copyText, notify, passwordDigest, signOut } = demo
const accountLinks = [
  { id: 'payout-account', icon: 'card', tone: 'lime', label: ['收款账户', 'Payout account'] },
  { id: 'ledger', icon: 'receipt', tone: 'blue', label: ['资金明细', 'Balance history'] },
  { id: 'rental-records', icon: 'game', tone: 'gold', label: ['出租记录', 'Rental records'] },
  { id: 'shop-orders', icon: 'gift', tone: 'purple', label: ['购买记录', 'Purchases'] },
]
const settingsLinks = [
  { id: 'security', icon: 'shield', tone: 'green', label: ['安全中心', 'Security center'] },
  { id: 'help', icon: 'help', tone: 'blue', label: ['帮助中心', 'Help center'] },
  { id: 'about', icon: 'info', tone: 'lime', label: ['关于我们', 'About us'] },
]
const aboutLinks = [
  { id: 'help', icon: 'help', tone: 'blue', label: ['帮助中心', 'Help center'], summary: ['出租、商城和资金常见问题', 'Rental, shop and payment FAQs'] },
  { id: 'terms', icon: 'terms', tone: 'purple', label: ['租赁条款', 'Rental terms'], summary: ['出租前请仔细阅读', 'Read before renting out an account'] },
  { id: 'support', icon: 'headset', tone: 'green', label: ['在线客服', 'Online support'], summary: ['有问题随时咨询', 'Contact us with your questions'] },
]
const loggingOut = ref(false)
const error = ref('')
const pending = ref(false)
const passwords = reactive({ current: '', next: '', confirmation: '' })
const passwordVisible = reactive({ current: false, next: false, confirmation: false })
const invalidCurrent = ref(false)
const passwordForm = ref(null)
const isPaymentPassword = computed(() => route.value.name === 'payment-password')
const passwordReturnPage = computed(() => isPaymentPassword.value && route.value.id === 'withdraw' ? 'withdraw' : 'security')
const sixDigits = /^[0-9]{6}$/
const passwordRules = computed(() => {
  const value = passwords.next
  if (isPaymentPassword.value) return [{ ok: sixDigits.test(value), label: l('仅限 6 位数字', 'Exactly six digits') }]
  const length = [...value].length
  return [
    { ok: length >= 8 && length <= 20, label: l('8–20 位字符', '8–20 characters') },
    { ok: /\p{L}/u.test(value) && /\p{N}/u.test(value), label: l('同时包含字母和数字', 'Contains letters and numbers') },
    { ok: !!passwords.current && !!value && value !== passwords.current, label: l('与当前密码不同', 'Different from your current password') },
  ]
})
const passwordsMatch = computed(() => passwords.next === passwords.confirmation)
const passwordStrength = computed(() => {
  if (isPaymentPassword.value || !passwords.next) return 0
  if (!passwordRules.value[0].ok || !passwordRules.value[1].ok) return 1
  return [...passwords.next].length >= 12 || /[^\p{L}\p{N}]/u.test(passwords.next) ? 3 : 2
})
const canSavePassword = computed(() => !!passwords.current && passwordRules.value.every(({ ok }) => ok) && passwordsMatch.value && !pending.value)
const defaultPassword = 'RentDemo123!'
watch(passwords, () => { error.value = ''; invalidCurrent.value = false })
const remote = useRemote(() => ['profile', 'about'].includes(route.value.name) ? locale.value : null, async (language) => {
  if (route.value.name === 'about') return (await api('content', { query: { language } })).about.body
  server.profile = await api('me')
  server.balance = server.profile.balance_cents
  return server.profile
})
const photo = computed(() => live ? assetUrl(server.profile?.avatar_url) : state.avatarUrl)
const profileAccount = computed(() => live ? server.profile?.phone ?? '—' : state.demoPhone || member.account)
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

function updatePasswordInput(field, event) {
  if (event.isComposing) return
  const input = event.target
  if (isPaymentPassword.value) input.value = input.value.replace(/[^0-9]/g, '').slice(0, 6)
  passwords[field] = input.value
}

async function changePassword() {
  if (!canSavePassword.value) return
  error.value = ''
  if (new TextEncoder().encode(passwords.next).length > 72 || passwords.next.includes('\0')) {
    error.value = l('新密码最多支持 72 字节，且不能包含空字符', 'Use up to 72 bytes and no null characters')
    return
  }
  pending.value = true
  try {
    if (isPaymentPassword.value) {
      const destination = passwordReturnPage.value
      if (live) {
        await api('me/payment-password', { method: 'PUT', body: {
          current_password: passwords.current, payment_password: passwords.next, payment_password_confirmation: passwords.confirmation,
        } })
      } else if (!await matchesPassword(passwords.current)) {
        error.value = l('当前密码不正确', 'Incorrect current password')
        invalidCurrent.value = true
        return
      }
      notify(l('支付密码已保存', 'Payment password saved'))
      if (route.value.name === 'payment-password') back(destination)
      return
    }
    if (live) {
      await api('me/password', { method: 'PUT', body: { current_password: passwords.current, password: passwords.next, password_confirmation: passwords.confirmation } })
      emit('passwordUpdated')
      endSession()
      go('login', '', true)
      return
    }
    if (!await matchesPassword(passwords.current)) {
      error.value = l('当前密码不正确', 'Incorrect current password')
      invalidCurrent.value = true
      return
    }
    state.passwordDigest = await passwordDigest(passwords.next)
    emit('passwordUpdated')
    signOut()
  } catch (failure) {
    error.value = live ? failure.message : l('保存失败，请重试', 'Could not save. Try again.')
    invalidCurrent.value = Boolean(failure.fields?.current_password)
  } finally {
    pending.value = false
    if (invalidCurrent.value) {
      await nextTick()
      passwordForm.value?.querySelector('#current-login-password')?.focus()
    }
  }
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
            <span class="profile-menu-icon menu-icon-tile" :data-tone="item.tone"><MenuIcon :name="item.icon" /></span>
            <span>{{ local(item.label) }}</span>
          </button>
        </div>
      </section>

      <section class="profile-section" aria-labelledby="profile-settings-heading">
        <h2 id="profile-settings-heading">{{ l('账户与支持', 'Account and support') }}</h2>
        <div class="profile-settings">
          <button v-for="item in settingsLinks" :key="item.id" class="profile-setting" type="button" @click="go(item.id)">
            <span class="profile-menu-icon menu-icon-tile" :data-tone="item.tone"><MenuIcon :name="item.icon" /></span>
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
      <PageTitle class="about-toolbar" :title="l('关于我们', 'About us')" fallback="profile" />
      <section class="about-hero" aria-labelledby="about-brand">
        <span class="about-brand-icon menu-icon-tile" data-tone="lime"><MenuIcon name="brand-home" /></span>
        <div>
          <h2 id="about-brand">{{ t('brand') }}</h2>
          <p>{{ l('账号出租 · 商城 · 收益明细', 'Account rentals · Shop · Earnings') }}</p>
        </div>
      </section>
      <LoadState v-if="live" :busy="remote.busy.value && !remote.data.value" :error="remote.error.value" @retry="remote.reload" />
      <div v-if="live && remote.data.value?.html" class="article-rich-body about-description" v-html="remote.data.value.html"></div>
      <p v-else-if="!live || remote.data.value" class="content-copy about-description">{{ live ? remote.data.value.text : l('租赁网为会员提供账号出租、商城购买和收益明细。出租租金按项目约定按天结算。', 'RentHub offers account rentals, shop purchases and earnings records. Rent is paid daily according to the project terms.') }}</p>
      <dl class="about-facts">
        <div><dt>{{ l('常见收益周期', 'Typical term') }}</dt><dd>{{ l('30 天', '30 days') }}</dd></div>
        <div><dt>{{ l('每日发放（新加坡时间）', 'Daily payout (Singapore time)') }}</dt><dd><time datetime="12:00">12:00</time></dd></div>
        <div><dt>{{ l('USDT 提现网络', 'USDT withdrawal network') }}</dt><dd>BEP20</dd></div>
      </dl>
      <nav class="profile-section" aria-labelledby="about-more">
        <h2 id="about-more">{{ l('更多', 'More') }}</h2>
        <div class="profile-settings">
          <a v-for="item in aboutLinks" :key="item.id" class="profile-setting profile-setting-detailed about-link" :href="'#/' + item.id" @click.exact.prevent="go(item.id)">
            <span class="profile-menu-icon menu-icon-tile" :data-tone="item.tone"><MenuIcon :name="item.icon" /></span>
            <span>{{ local(item.label) }}<small>{{ local(item.summary) }}</small></span>
            <AppIcon name="chevron" class="profile-menu-arrow" />
          </a>
        </div>
      </nav>
      <footer class="about-footer">© 2026 {{ t('brand') }}</footer>
    </template>
    <template v-else-if="route.name === 'security'">
      <PageTitle class="security-toolbar" :title="l('安全中心', 'Security center')" fallback="profile" />
      <section class="detail-banner security-hero" aria-labelledby="security-hero-title">
        <span class="profile-menu-icon menu-icon-tile" data-tone="green"><MenuIcon name="shield" /></span>
        <div>
          <h2 id="security-hero-title">{{ l('账号保护中', 'Account protection') }}</h2>
          <p>{{ l('定期修改密码，不要把账号密码告诉他人。', 'Change your password regularly and keep it private.') }}</p>
        </div>
      </section>
      <section class="profile-section" aria-labelledby="security-account-title">
        <h2 id="security-account-title">{{ l('账号安全', 'Account security') }}</h2>
        <div class="profile-settings">
          <a class="profile-setting profile-setting-detailed" href="#/password" @click.exact.prevent="go('password')">
            <span class="profile-menu-icon menu-icon-tile" data-tone="lime"><MenuIcon name="lock" /></span>
            <span>{{ l('登录密码', 'Login password') }}<small>{{ l('修改后需要重新登录', 'Sign in again after changing your password') }}</small></span>
            <AppIcon name="chevron" class="profile-menu-arrow" />
          </a>
          <a class="profile-setting profile-setting-detailed" href="#/payment-password" @click.exact.prevent="go('payment-password')">
            <span class="profile-menu-icon menu-icon-tile" data-tone="purple"><MenuIcon name="lock" /></span>
            <span>{{ l('支付密码', 'Payment password') }}<small>{{ l('设置或修改提现使用的 6 位数字密码', 'Set or change the six-digit password used for withdrawals') }}</small></span>
            <AppIcon name="chevron" class="profile-menu-arrow" />
          </a>
          <a class="profile-setting profile-setting-detailed" href="#/payout-account" @click.exact.prevent="go('payout-account')">
            <span class="profile-menu-icon menu-icon-tile" data-tone="blue"><MenuIcon name="card" /></span>
            <span>{{ l('收款账户', 'Payout account') }}<small>{{ l('管理提现使用的 BEP20 地址', 'Manage your BEP20 withdrawal address') }}</small></span>
            <AppIcon name="chevron" class="profile-menu-arrow" />
          </a>
        </div>
      </section>
      <section class="profile-section" aria-labelledby="security-device-title">
        <h2 id="security-device-title">{{ l('本机', 'This device') }}</h2>
        <div class="profile-settings">
          <button class="profile-setting profile-setting-detailed security-clear-cache" type="button" @click="clearCache">
            <span class="profile-menu-icon menu-icon-tile" data-tone="gold"><MenuIcon name="trash" /></span>
            <span>{{ l('清理缓存', 'Clear cache') }}<small>{{ l('清除本机保存的临时缓存', 'Remove temporary files on this device') }}</small></span>
            <AppIcon name="chevron" class="profile-menu-arrow" />
          </button>
        </div>
      </section>
      <div class="security-support">
        <div>
          <strong>{{ l('发现账号异常？', 'Notice unusual activity?') }}</strong>
          <p>{{ l('立即修改密码，并联系在线客服', 'Change your password and contact support') }}</p>
        </div>
        <a class="button button-primary" href="#/support" @click.exact.prevent="go('support')">{{ l('联系客服', 'Contact support') }}</a>
      </div>
    </template>
    <template v-else-if="route.name === 'password' || isPaymentPassword">
      <PageTitle class="password-toolbar" :title="isPaymentPassword ? l('支付密码', 'Payment password') : l('登录密码', 'Login password')" :fallback="passwordReturnPage" />
      <section class="detail-banner password-hero" aria-labelledby="password-hero-title">
        <span class="menu-icon-tile profile-menu-icon" data-tone="lime"><MenuIcon name="lock" /></span>
        <div>
          <h2 id="password-hero-title">{{ isPaymentPassword ? l('设置支付密码', 'Set payment password') : l('修改登录密码', 'Change login password') }}</h2>
          <p>{{ isPaymentPassword ? l('用于确认提现，请妥善保管', 'Used to confirm withdrawals. Keep it private.') : l('修改成功后，所有设备需要重新登录', 'After changing your password, sign in again on all devices') }}</p>
        </div>
      </section>
      <form ref="passwordForm" class="password-form" @submit.prevent="changePassword">
        <section aria-labelledby="password-current-title">
          <h2 id="password-current-title"><span aria-hidden="true">1</span>{{ l('验证当前密码', 'Verify your current password') }}</h2>
          <div class="password-card">
            <div class="password-field">
              <div class="password-field-head">
                <label for="current-login-password">{{ isPaymentPassword ? l('当前登录密码', 'Current login password') : l('当前密码', 'Current password') }}</label>
                <a href="#/support" @click.exact.prevent="go('support')">{{ l('忘记密码？', 'Forgot password?') }}</a>
              </div>
              <div class="password-input">
                <input id="current-login-password" v-model="passwords.current" :type="passwordVisible.current ? 'text' : 'password'"
                  autocomplete="current-password" :placeholder="l('输入当前密码', 'Enter current password')" :aria-invalid="invalidCurrent" :disabled="pending" required />
                <button type="button" :aria-label="passwordVisible.current ? l('隐藏当前密码', 'Hide current password') : l('显示当前密码', 'Show current password')" @click="passwordVisible.current = !passwordVisible.current">
                  <AppIcon :name="passwordVisible.current ? 'balance-hidden' : 'balance-visible'" />
                </button>
              </div>
            </div>
          </div>
        </section>
        <section aria-labelledby="password-new-title">
          <h2 id="password-new-title"><span aria-hidden="true">2</span>{{ isPaymentPassword ? l('设置支付密码', 'Set payment password') : l('设置新密码', 'Set a new password') }}</h2>
          <div class="password-card">
            <div class="password-field">
              <label for="new-login-password">{{ isPaymentPassword ? l('支付密码', 'Payment password') : l('新密码', 'New password') }}</label>
              <div class="password-input">
                <input id="new-login-password" :value="passwords.next" :type="passwordVisible.next ? 'text' : 'password'" autocomplete="new-password"
                  :inputmode="isPaymentPassword ? 'numeric' : undefined" :pattern="isPaymentPassword ? '[0-9]{6}' : undefined"
                  :placeholder="isPaymentPassword ? l('输入 6 位数字', 'Enter six digits') : l('8–20 位，含字母和数字', '8–20 characters, letters and numbers')"
                  aria-describedby="password-rules" :disabled="pending" required @input="updatePasswordInput('next', $event)" @compositionend="updatePasswordInput('next', $event)" />
                <button type="button" :aria-label="passwordVisible.next ? l('隐藏新密码', 'Hide new password') : l('显示新密码', 'Show new password')" @click="passwordVisible.next = !passwordVisible.next">
                  <AppIcon :name="passwordVisible.next ? 'balance-hidden' : 'balance-visible'" />
                </button>
              </div>
            </div>
            <div v-if="!isPaymentPassword" class="password-meter" :data-strength="passwordStrength" role="status">
              <span v-for="segment in 3" :key="segment" class="password-meter-segment" :class="{ filled: segment <= passwordStrength }" aria-hidden="true"></span>
              <span>{{ ['', l('弱', 'Weak'), l('中', 'Medium'), l('强', 'Strong')][passwordStrength] }}</span>
            </div>
            <ul id="password-rules" class="password-rules">
              <li v-for="rule in passwordRules" :key="rule.label" :class="{ passed: rule.ok }">
                <span aria-hidden="true"><AppIcon v-if="rule.ok" name="check" /></span>{{ rule.label }}
              </li>
            </ul>
            <div class="password-field">
              <label for="confirm-login-password">{{ isPaymentPassword ? l('确认支付密码', 'Confirm payment password') : l('确认新密码', 'Confirm new password') }}</label>
              <div class="password-input">
                <input id="confirm-login-password" :value="passwords.confirmation" :type="passwordVisible.confirmation ? 'text' : 'password'" autocomplete="new-password"
                  :inputmode="isPaymentPassword ? 'numeric' : undefined" :pattern="isPaymentPassword ? '[0-9]{6}' : undefined"
                  :placeholder="isPaymentPassword ? l('再次输入 6 位数字', 'Enter the six digits again') : l('再次输入新密码', 'Enter the new password again')"
                  :aria-invalid="!!passwords.confirmation && !passwordsMatch" :disabled="pending" required @input="updatePasswordInput('confirmation', $event)" @compositionend="updatePasswordInput('confirmation', $event)" />
                <button type="button" :aria-label="passwordVisible.confirmation ? l('隐藏确认密码', 'Hide password confirmation') : l('显示确认密码', 'Show password confirmation')" @click="passwordVisible.confirmation = !passwordVisible.confirmation">
                  <AppIcon :name="passwordVisible.confirmation ? 'balance-hidden' : 'balance-visible'" />
                </button>
              </div>
            </div>
            <p v-if="passwords.confirmation" class="password-match" :class="{ matched: passwordsMatch }" role="status">
              <AppIcon :name="passwordsMatch ? 'check' : 'close'" />{{ passwordsMatch ? l('两次输入一致', 'Passwords match') : l('两次输入的新密码不一致', 'The new passwords do not match') }}
            </p>
          </div>
        </section>
        <p v-if="error" class="password-error" role="alert"><AppIcon name="info" />{{ error }}</p>
        <button type="submit" class="button button-primary full" :disabled="!canSavePassword">{{ pending ? l('保存中…', 'Saving…') : isPaymentPassword ? l('保存支付密码', 'Save payment password') : l('保存新密码', 'Save new password') }}</button>
      </form>
      <p v-if="!live && !state.passwordDigest" class="password-demo-tip"><AppIcon name="info" />{{ l('初始测试密码', 'Initial test password') }} <strong>{{ defaultPassword }}</strong></p>
    </template>
  </section>
</template>

<style src="./profile.css"></style>
<style src="./about.css"></style>
<style src="./security.css"></style>
<style src="./password.css"></style>
