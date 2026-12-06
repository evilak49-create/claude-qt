<script setup>
import { computed, nextTick, onMounted, onUnmounted, reactive, ref, watch } from 'vue'
import { getCountries, getCountryCallingCode, parsePhoneNumberFromString } from 'libphonenumber-js/min'
import AppIcon from './AppIcon.vue'
import DialogSheet from './DialogSheet.vue'
import AvatarPicker from './AvatarPicker.vue'
import RegionAvatar from './RegionAvatar.vue'
import MenuIcon from './MenuIcon.vue'
import { member } from './demo-data.js'
import { demo } from './demo-platform.js'
import { api, authenticate, live, server } from './member-api.js'
import { avatarDataUrl } from './avatar-file.js'
import './auth.css'

const props = defineProps({ countryHint: { type: String, default: '' } })
const emit = defineEmits(['language'])
const { route, go, back, l, t, locale, state, passwordDigest } = demo
const registering = computed(() => route.value.name === 'register')
const nextPage = computed(() => route.value.id === 'support' ? 'support' : 'home')
const defaultPassword = 'RentDemo123!'
const form = reactive({
  phone: registering.value || live ? '' : member.account,
  password: '',
  confirmation: '',
  captcha: '',
  telegram: '',
  whatsapp: '',
  invite: new URLSearchParams(location.search).get('invite') || '',
})
const passwordVisible = reactive({ password: false, confirmation: false })
const passwordFields = computed(() => [
  { key: 'password', label: l('密码', 'Password'), hint: registering.value ? l('至少 8 位', 'At least 8 characters') : l('输入密码', 'Enter your password'), autocomplete: registering.value ? 'new-password' : 'current-password' },
  ...(registering.value ? [{ key: 'confirmation', label: l('确认密码', 'Confirm password'), hint: l('再次输入密码', 'Re-enter your password'), autocomplete: 'new-password' }] : []),
])
const countryCodes = getCountries()
const countryFlags = import.meta.glob('/node_modules/flag-icons/flags/4x3/*.svg', { eager: true, import: 'default', query: '?url' })
const flagFileNames = { AC: 'sh-ac', TA: 'sh-ta' }
const featuredCountries = 'CN HK TW MO SG MY TH VN ID PH JP KR IN AE US CA GB AU BR RU'.split(' ')
const browserCountry = new Intl.Locale(navigator.language || 'zh-CN').maximize().region
const country = ref(countryCodes.includes(browserCountry) ? browserCountry : 'CN')
const countryPickerOpen = ref(false)
const countryTrigger = ref(null)
const countryQuery = ref('')
let countryChanged = false
watch(() => props.countryHint, (hint) => {
  if (!countryChanged && countryCodes.includes(hint)) country.value = hint
}, { immediate: true })
const countryOptions = computed(() => {
  const names = new Intl.DisplayNames([locale.value], { type: 'region' })
  const english = new Intl.DisplayNames(['en'], { type: 'region' })
  const chinese = new Intl.DisplayNames(['zh-CN'], { type: 'region' })
  const options = countryCodes.map((code) => ({
    code,
    name: code === 'CN' && locale.value === 'zh-CN' ? '中国大陆' : names.of(code),
    english: english.of(code),
    chinese: chinese.of(code),
    prefix: getCountryCallingCode(code),
    flag: countryFlags['/node_modules/flag-icons/flags/4x3/' + (flagFileNames[code] ?? code.toLowerCase()) + '.svg'],
  }))
  return [
    ...featuredCountries.map((code) => options.find((option) => option.code === code)).filter(Boolean),
    ...options.filter((option) => !featuredCountries.includes(option.code))
      .sort((left, right) => left.name.localeCompare(right.name, locale.value)),
  ]
})
const selectedCountry = computed(() => countryOptions.value.find((option) => option.code === country.value))
const avatarOpen = ref(false)
const avatarChoice = ref(null)
const avatarPresetCountry = ref(null)
const avatarFile = ref(null)
const avatarPhoto = ref('')

function saveRegistrationAvatar({ preset, presetCountry = null, file }) {
  if (avatarPhoto.value) URL.revokeObjectURL(avatarPhoto.value)
  avatarChoice.value = preset
  avatarPresetCountry.value = presetCountry
  avatarFile.value = file
  avatarPhoto.value = file ? URL.createObjectURL(file) : ''
  avatarOpen.value = false
}

const countryPrefix = computed(() => '+' + getCountryCallingCode(country.value))
const filteredCountries = computed(() => {
  const query = countryQuery.value.normalize('NFKC').trim().toLowerCase()
  if (!query || query === '+') return countryOptions.value
  const prefix = query.replace(/^\+\s*/, '')
  return countryOptions.value.filter((option) => /^\+?\s*\d+$/.test(query)
    ? option.prefix.startsWith(prefix)
    : [option.code, option.name, option.english, option.chinese].some((text) => text.toLowerCase().includes(query)))
})

function openCountryPicker() {
  countryQuery.value = ''
  countryPickerOpen.value = true
}

async function closeCountryPicker() {
  countryPickerOpen.value = false
  await nextTick()
  countryTrigger.value?.focus()
}

function selectCountry(code) {
  countryChanged = true
  country.value = code
  closeCountryPicker()
}
const languageLabel = computed(() => server.languages.find(({ code }) => code === locale.value)?.label
  ?? (locale.value === 'zh-CN' ? '简体中文' : 'English'))

const captcha = ref(null)
const captchaPending = ref(false)
const captchaError = ref('')
const pending = ref(false)
const error = ref('')
const ready = computed(() => Boolean(form.phone.trim() && form.password
  && (!registering.value || (form.confirmation && captcha.value && /^[a-z0-9]{5}$/i.test(form.captcha.trim())))))

async function refreshCaptcha() {
  if (captchaPending.value) return
  captchaPending.value = true
  captcha.value = null
  captchaError.value = ''
  form.captcha = ''
  try {
    if (live) {
      captcha.value = await api('auth/register/captcha')
    } else {
      const answer = String(10000 + crypto.getRandomValues(new Uint32Array(1))[0] % 90000)
      const svg = '<svg xmlns="http://www.w3.org/2000/svg" width="120" height="42"><rect width="120" height="42" fill="#e9f4dc"/><path d="M0 34 120 8M0 12l120 14" stroke="#a2b695"/><text x="15" y="28" font-family="monospace" letter-spacing="4" font-size="22" font-weight="700" fill="#21432a">' + answer + '</text></svg>'
      captcha.value = { id: 'demo', image: 'data:image/svg+xml,' + encodeURIComponent(svg), answer }
    }
  } catch {
    captchaError.value = l('验证码加载失败，请点击重试', 'Could not load the image. Tap to retry.')
  } finally {
    captchaPending.value = false
  }
}

function registrationData() {
  const phone = parsePhoneNumberFromString(form.phone.trim(), { defaultCountry: country.value, extract: false })
  if (!phone?.isPossible() || phone.ext) throw new Error(l('请输入有效的手机号码', 'Enter a valid mobile number'))
  if (form.password.length < 8) throw new Error(l('密码至少需要 8 位', 'Use at least eight characters'))
  if (form.password !== form.confirmation) throw new Error(l('两次输入的密码不一致', 'The passwords do not match'))
  const telegram = form.telegram.trim()
  if (telegram && !/^@?[a-z0-9_]{1,32}$/i.test(telegram)) throw new Error(l('请输入有效的 Telegram 用户名', 'Enter a valid Telegram username'))
  const whatsapp = form.whatsapp.trim()
    ? parsePhoneNumberFromString(form.whatsapp.trim(), { defaultCountry: country.value, extract: false })
    : null
  if (form.whatsapp.trim() && (!whatsapp?.isPossible() || whatsapp.ext)) {
    throw new Error(l('请输入有效的 WhatsApp 号码', 'Enter a valid WhatsApp number'))
  }
  return {
    phone: phone.number,
    phone_country: phone.country || (phone.countryCallingCode === getCountryCallingCode(country.value) ? country.value : undefined),
    avatar_country: country.value,
    avatar_preset: avatarChoice.value ?? undefined,
    avatar_preset_country: avatarPresetCountry.value ?? undefined,
    password: form.password,
    password_confirmation: form.confirmation,
    invite_code: form.invite.trim() || undefined,
    captcha_id: captcha.value.id,
    captcha_answer: form.captcha.trim(),
    telegram: telegram || undefined,
    whatsapp: whatsapp?.number,
  }
}

function loginPhone() {
  const phone = form.phone.trim()
  if (!live && !state.demoPhone) return phone
  const parsed = parsePhoneNumberFromString(phone, { defaultCountry: country.value, extract: false })
  return parsed?.isPossible() && !parsed.ext ? parsed.number : phone
}

const invalidCaptcha = () => l('图片验证码错误或已过期。', 'The image code is incorrect or has expired.')

async function submit() {
  if (!ready.value || pending.value) return
  error.value = ''
  if (new TextEncoder().encode(form.password).length > 72) {
    error.value = l('密码最多支持 72 字节', 'Use a password of at most 72 bytes')
    return
  }
  let data
  try {
    data = registering.value ? registrationData() : { phone: loginPhone(), password: form.password }
  } catch (validation) {
    error.value = validation.message
    return
  }
  pending.value = true
  try {
    if (live) {
      await authenticate(registering.value ? 'register' : 'login', data, registering.value ? avatarFile.value : null)
    } else if (registering.value) {
      if (captcha.value.answer !== data.captcha_answer) {
        error.value = invalidCaptcha()
        await refreshCaptcha()
        return
      }
      state.avatarUrl = await avatarDataUrl(avatarFile.value)
      state.avatarPreset = avatarChoice.value
      state.avatarPresetCountry = avatarPresetCountry.value
      state.avatarCountry = data.avatar_country
      state.demoPhone = data.phone
      state.passwordDigest = await passwordDigest(form.password)
      state.signedIn = true
    } else {
      const validAccount = [member.account, 'rental-demo', state.demoPhone].includes(data.phone)
      const validPassword = state.passwordDigest ? await passwordDigest(form.password) === state.passwordDigest : form.password === defaultPassword
      if (!validAccount || !validPassword) {
        error.value = l('本地测试账号或密码不正确', 'Incorrect local test username or password')
        return
      }
      state.signedIn = true
    }
    go(live && server.profile?.password_reset_required ? 'password' : nextPage.value, '', true)
  } catch (failure) {
    error.value = failure.fields?.captcha_answer || failure.fields?.captcha_id
      ? invalidCaptcha()
      : failure.message
    if (registering.value) await refreshCaptcha()
  } finally {
    pending.value = false
  }
}

onMounted(() => { if (registering.value) refreshCaptcha() })
onUnmounted(() => { if (avatarPhoto.value) URL.revokeObjectURL(avatarPhoto.value) })
</script>

<template>
  <section class="page-stack auth-page" :class="{ 'auth-registration': registering }">
    <header class="auth-toolbar">
      <button v-if="registering" class="toolbar-icon back-button auth-back" type="button" :aria-label="l('返回', 'Back')" @click="back('login')">
        <AppIcon name="chevron" />
      </button>
      <span v-else class="auth-brand"><span class="auth-logo"><MenuIcon name="brand-home" /></span><span>{{ t('brand') }}</span></span>
      <div class="auth-heading-actions">
        <button class="auth-language" type="button" :aria-label="t('language') + ' · ' + languageLabel" aria-haspopup="dialog" @click="emit('language')">
          <AppIcon name="globe" /><span>{{ languageLabel }}</span><AppIcon name="down" class="auth-language-chevron" />
        </button>
        <button class="auth-support-button" type="button" :aria-label="t('support')" :title="t('support')" @click="go('support')">
          <MenuIcon name="headset" />
        </button>
      </div>
    </header>
    <div class="auth-heading">
      <h1>{{ registering ? l('创建账号', 'Create an account') : l('欢迎回来', 'Welcome back') }}</h1>
      <p>{{ registering ? l('注册后即可出租账号或在商城购买', 'Sign up to rent out accounts or buy them in the shop') : l('登录租赁网，查看出租与收益', 'Sign in to view your rentals and earnings') }}</p>
    </div>

    <form class="auth-form form-stack" @submit.prevent="submit">
      <fieldset :disabled="pending">
        <div class="detail-form auth-field-card">
          <h2 v-if="registering">{{ l('账号信息', 'Account information') }}</h2>
          <button v-if="registering" type="button" class="auth-registration-avatar" aria-haspopup="dialog" @click="avatarOpen = true">
            <span class="auth-registration-avatar-image"><RegionAvatar :country="avatarPresetCountry || country" :preset="avatarChoice" :photo="avatarPhoto" /></span>
            {{ l('更换头像', 'Change avatar') }}
          </button>
          <div class="auth-field">
            <label for="auth-phone-number">{{ registering || live ? l('手机号码', 'Mobile number') : l('会员账号', 'Member account') }}</label>
            <div class="auth-phone">
              <button ref="countryTrigger" class="auth-country" type="button" aria-haspopup="dialog" :aria-expanded="countryPickerOpen"
                :aria-label="l('国家区号', 'Country code') + ' · ' + selectedCountry.name + ' ' + countryPrefix" @click="openCountryPicker">
                <img class="auth-country-flag" :src="selectedCountry.flag" width="24" height="18" alt="" />
                <strong>{{ countryPrefix }}</strong>
                <AppIcon name="down" />
              </button>
              <input id="auth-phone-number" v-model="form.phone" :type="live || registering ? 'tel' : 'text'"
                :autocomplete="registering ? 'tel-national' : 'username'"
                :placeholder="live || registering ? l('输入手机号', 'Mobile number') : l('输入会员账号', 'Enter your member account')" maxlength="32" required />
            </div>
          </div>
          <label v-for="field in passwordFields" :key="field.key">{{ field.label }}
            <span class="auth-password">
              <input v-model="form[field.key]" :type="passwordVisible[field.key] ? 'text' : 'password'"
                :autocomplete="field.autocomplete" :placeholder="field.hint" required />
              <button type="button" :aria-label="passwordVisible[field.key] ? l('隐藏密码', 'Hide password') : l('显示密码', 'Show password')"
                @click="passwordVisible[field.key] = !passwordVisible[field.key]">
                <AppIcon :name="passwordVisible[field.key] ? 'balance-hidden' : 'balance-visible'" />
              </button>
            </span>
          </label>
          <template v-if="registering">
            <div class="auth-captcha">
              <label>{{ l('图片验证码', 'Image verification code') }}
                <input v-model="form.captcha" :placeholder="l('输入右侧字符', 'Enter the characters')" autocomplete="off" autocapitalize="characters" maxlength="5" required />
              </label>
              <button type="button" class="auth-captcha-image" :disabled="captchaPending" :aria-label="l('刷新图片验证码', 'Refresh image verification code')" @click="refreshCaptcha">
                <img v-if="captcha" :src="captcha.image" :alt="l('图片验证码', 'Image verification code')" width="120" height="42" />
                <span v-else>{{ captchaPending ? l('加载中…', 'Loading…') : l('获取验证码', 'Get a code') }}</span>
                <span v-if="captcha" class="auth-captcha-refresh" aria-hidden="true">↻</span>
              </button>
            </div>
            <p v-if="captchaError" class="auth-form-error" role="status">{{ captchaError }}</p>
          </template>
          <template v-else>
            <button type="button" class="text-button auth-forgot" @click="go('support')">{{ l('忘记密码？', 'Forgot password?') }}</button>
            <p v-if="error" class="auth-form-error" role="alert">{{ error }}</p>
            <button class="button button-primary full" type="submit" :disabled="pending || !ready">
              {{ pending ? l('提交中…', 'Submitting…') : l('登录', 'Sign in') }}
            </button>
            <p v-if="!live" class="auth-demo-note">
              {{ l('请使用本地测试账号登录。', 'Sign in with your local test account.') }} <strong v-if="!state.passwordDigest">{{ defaultPassword }}</strong>
            </p>
          </template>
        </div>
        <template v-if="registering">
          <div class="detail-form auth-field-card">
            <h2 class="auth-contact-heading">{{ l('联系方式', 'Contact details') }} <small>{{ l('选填', 'Optional') }}</small></h2>
            <label>Telegram
              <span class="auth-contact-input">
                <span class="auth-contact-mark auth-telegram"><MenuIcon name="telegram" /></span>
                <input v-model="form.telegram" placeholder="@username" autocapitalize="off" spellcheck="false" maxlength="33" />
              </span>
            </label>
            <label>WhatsApp
              <span class="auth-contact-input">
                <span class="auth-contact-mark auth-whatsapp"><MenuIcon name="whatsapp" /></span>
                <input v-model="form.whatsapp" type="tel" :placeholder="l('输入 WhatsApp 号码', 'WhatsApp number')" maxlength="32" />
              </span>
            </label>
            <label>{{ l('邀请码', 'Invite code') }}
              <input v-model="form.invite" :placeholder="l('输入邀请码', 'Enter an invite code')" maxlength="24" autocomplete="off" />
            </label>
          </div>
          <p v-if="error" class="auth-form-error" role="alert">{{ error }}</p>
          <button class="button button-primary full" type="submit" :disabled="pending || !ready">
            {{ pending ? l('提交中…', 'Submitting…') : l('注册', 'Register') }}
          </button>
        </template>
      </fieldset>
    </form>

    <p class="auth-switch">
      {{ registering ? l('已有账号？', 'Already have an account?') : l('还没有账号？', 'Need an account?') }}
      <button class="text-button" type="button" @click="go(registering ? 'login' : 'register', route.id === 'support' ? 'support' : '')">
        {{ registering ? l('去登录', 'Sign in') : l('立即注册', 'Create an account') }}
      </button>
    </p>
    <AvatarPicker v-if="avatarOpen" :country="country" :preset="avatarChoice" :preset-country="avatarPresetCountry" :photo="avatarPhoto" @close="avatarOpen = false" @save="saveRegistrationAvatar" />
    <DialogSheet v-if="countryPickerOpen" class="auth-country-sheet" :title="l('选择国家或地区', 'Country or region')" @close="closeCountryPicker">
      <label class="auth-country-search">
        <MenuIcon name="search" />
        <input v-model="countryQuery" type="search" :aria-label="l('搜索国家或区号', 'Search country or code')"
          :placeholder="l('搜索国家或区号', 'Search country or code')" autocomplete="off" />
      </label>
      <ul v-if="filteredCountries.length" class="auth-country-list">
        <li v-for="option in filteredCountries" :key="option.code">
          <button type="button" class="auth-country-option" :aria-pressed="option.code === country" @click="selectCountry(option.code)">
            <img class="auth-country-flag" :src="option.flag" width="24" height="18" alt="" loading="lazy" />
            <span>{{ option.name }}</span>
            <span class="auth-country-dial">+{{ option.prefix }}</span>
            <AppIcon v-if="option.code === country" name="check" />
          </button>
        </li>
      </ul>
      <p v-else class="auth-country-empty" role="status">{{ l('没有找到匹配的国家', 'No matching country') }}</p>
    </DialogSheet>

  </section>
</template>
