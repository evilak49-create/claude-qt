<script setup>
import { computed, defineAsyncComponent, onMounted, onUnmounted, ref, watch } from 'vue'
import AppIcon from './AppIcon.vue'
import AnnouncementPopups from './AnnouncementPopups.vue'
import DialogSheet from './DialogSheet.vue'
import LoadState from './LoadState.vue'
import MenuIcon from './MenuIcon.vue'
import PageTitle from './PageTitle.vue'
import { languageForCountry } from './auth-region.js'
import EmptyState from './EmptyState.vue'
import { navigation, rentals } from './demo-home.js'
import { demo } from './demo-platform.js'
import { api, live, liveRental, server, signedIn, updateServerBalance, useRemote } from './member-api.js'

const AccountPages = defineAsyncComponent(() => import('./AccountPages.vue'))
const AuthPages = defineAsyncComponent(() => import('./AuthPages.vue'))
const EngagementPages = defineAsyncComponent(() => import('./EngagementPages.vue'))
const FundsPages = defineAsyncComponent(() => import('./FundsPages.vue'))
const ShopPages = defineAsyncComponent(() => import('./ShopPages.vue'))
const RentalPages = defineAsyncComponent(() => import('./RentalPages.vue'))

const builtInLanguages = [
  { code: 'zh-CN', label: '简体中文' },
  { code: 'en', label: 'English' },
]

const { locale, l, t, route, go, local, dollars: money, activeRentals, today, totalEarned, notice } = demo
const languages = computed(() => live && server.languages.length ? server.languages : builtInLanguages)
const projectName = (project) => local(project.name)
const projectTotal = (project) => project.daily * project.days
const profit = (project) => live ? (project.returnPercent == null ? '—' : project.returnPercent + '%') : project.cost ? ((projectTotal(project) - project.cost) * 100 / project.cost).toFixed(0) + '%' : '—'

const languageOpen = ref(false)
const localePending = ref(false)
const localeError = ref('')
const authPage = computed(() => ['login', 'register'].includes(route.value.name))
const authCountry = ref('')
let countryLookupStarted = false
let languageManuallySelected = localStorage.getItem('rental-language-manual') === '1'
let languageRequest = 0
let activePackVersion = null
const authLanguage = () => !languageManuallySelected && authCountry.value
  ? languageForCountry(authCountry.value, languages.value)
  : ''
const rootPage = computed(() => navigation.some((item) => item.id === route.value.name))
const guest = computed(() => live && !signedIn.value)
const homeLanguage = () => route.value.name === 'home' ? locale.value : null
const memberHomeLanguage = () => signedIn.value ? homeLanguage() : null
const remoteSummary = useRemote(memberHomeLanguage, updateServerBalance)
const remoteTagline = useRemote(homeLanguage, async (language) => (await api('content', { query: { language } })).home.tagline.text)
const remoteShowcase = useRemote(homeLanguage, async (language) => {
  const projects = await api('rentals/showcase', { query: { language } })
  return projects.map(liveRental)
})
const visibleRentals = computed(() => live ? (remoteShowcase.data.value ?? []) : rentals)
const projectBusy = computed(() => remoteShowcase.busy.value)
const projectError = computed(() => remoteShowcase.error.value)
const tagline = computed(() => remoteTagline.data.value ||
  l('出租你的账号，获得超高收益', 'Rent out your accounts and earn high returns'))
function reloadProjects() {
  remoteShowcase.reload()
}
const metrics = computed(() => [
  { id: 'total', label: t('total'), value: live && !server.home ? '—' : demo.money(live ? server.home.total_income_cents : totalEarned.value) },
  { id: 'active', label: l('出租中', 'Active rentals'), value: live ? server.home?.active_rental_count ?? '—' : activeRentals.value.length },
  { id: 'today', label: t('today'), value: live && !server.home ? '—' : '+' + demo.money(live ? server.home.today_income_cents : today.value) },
])
const routeComponents = {
  rent: RentalPages, 'rental-records': RentalPages, 'registration-guide': RentalPages, terms: RentalPages,
  shop: ShopPages, 'shop-orders': ShopPages, 'shop-rent': RentalPages,
  events: EngagementPages, team: EngagementPages, agents: EngagementPages, egg: EngagementPages,
  'team-guide': EngagementPages, 'agent-rules': EngagementPages, 'egg-rules': EngagementPages,
  help: EngagementPages, article: EngagementPages, 'payout-guide': EngagementPages, support: EngagementPages,
  deposit: FundsPages, 'deposit-records': FundsPages, withdraw: FundsPages, 'withdrawal-records': FundsPages, 'payout-account': FundsPages, 'payout-edit': FundsPages, ledger: FundsPages,
  profile: AccountPages, about: AccountPages, security: AccountPages, password: AccountPages,
}

async function selectLanguage(code, close = true) {
  const request = ++languageRequest
  if (close) languageManuallySelected = true
  localePending.value = true
  localeError.value = ''
  try {
    const pack = live ? await api('languages/' + encodeURIComponent(code) + '/pack') : null
    if (request !== languageRequest) return
    if (pack) {
      server.languagePack = pack.messages
      activePackVersion = pack.version
    }
    locale.value = code
    if (close) {
      localStorage.setItem('rental-language-manual', '1')
      languageOpen.value = false
    }
  } catch {
    if (request === languageRequest) localeError.value = l('语言加载失败，请重试', 'Could not load the language. Try again.')
  } finally {
    if (request === languageRequest) localePending.value = false
  }
}

watch(authPage, async (active) => {
  if (!active || !live || countryLookupStarted) return
  countryLookupStarted = true
  try {
    authCountry.value = (await api('auth/region')).country ?? ''
  } catch {
    return
  }
  if (!authPage.value || !server.languages.length) return
  const suggested = authLanguage()
  if (suggested && suggested !== locale.value) await selectLanguage(suggested, false)
}, { immediate: true })

let poll
async function refreshLanguagePack() {
  try {
    const config = await api('languages')
    server.languages = config.languages
    const language = config.languages.find((item) => item.code === locale.value)
    if (!localePending.value && language?.pack_version !== activePackVersion) {
      await selectLanguage(language?.code ?? config.default, false)
    }
  } catch { /* Keep the currently loaded language during a transient outage. */ }
}
let pollingDeposits = false
async function monitorDeposits() {
  if (!signedIn.value || pollingDeposits) return
  pollingDeposits = true
  try {
    const session = sessionStorage.getItem('rental-api-session')
    let cursor = sessionStorage.getItem('rental-deposit-cursor')
    let hasMore = false
    let amount = 0
    do {
      const result = await api('deposits/status', { query: { after: cursor } })
      if (!signedIn.value || sessionStorage.getItem('rental-api-session') !== session) return
      cursor = String(result.cursor)
      sessionStorage.setItem('rental-deposit-cursor', cursor)
      server.balance = result.balance_cents
      hasMore = result.has_more
      amount += result.credited.reduce((sum, credit) => sum + credit.amount_cents, 0)
    } while (hasMore)
    if (amount) {
      demo.notify(l('充值已到账 ', 'Deposit credited ') + '+' + demo.money(amount) + ' USD')
      if (route.value.name === 'home') remoteSummary.reload()
    }
  } catch { /* Transient polling errors retry on the next cycle. */ }
  finally { pollingDeposits = false }
}
watch(signedIn, (value) => { if (live && value) monitorDeposits() })
onMounted(async () => {
  if (!live) return
  try {
    const config = await api('languages')
    server.languages = config.languages
    const defaultLanguage = config.languages.some((item) => item.code === locale.value) ? locale.value : config.default
    await selectLanguage((authPage.value && authLanguage()) || defaultLanguage, false)
  } catch { /* Keep the built-in language available until discovery can be retried. */ }
  await monitorDeposits()
  poll = setInterval(() => {
    monitorDeposits()
    refreshLanguagePack()
    if (route.value.name === 'home' && locale.value !== 'zh-CN') {
      remoteSummary.reload()
      remoteTagline.reload()
      reloadProjects()
    }
  }, 15000)
})
onUnmounted(() => clearInterval(poll))
</script>

<template>
  <AnnouncementPopups v-if="live && route.name === 'home'" />
  <header v-if="route.name === 'home'" class="topbar">
    <div class="topbar-inner frame">
      <button class="brand" type="button" :aria-label="t('home')" @click="go('home')">
        <span class="brand-mark"><AppIcon name="logo" /></span>
      </button>
      <span class="brand-title">{{ t('brand') }}</span>
      <div class="topbar-actions">
        <button class="language-button home-toolbar-icon" type="button" :aria-label="t('language')" :title="t('language')" aria-haspopup="dialog" @click="languageOpen = true">
          <AppIcon name="globe" />
        </button>
        <button class="home-toolbar-icon home-toolbar-support" type="button" :aria-label="t('support')" :title="t('support')" @click="go('support')">
          <AppIcon name="headset" />
        </button>
      </div>
    </div>
  </header>

  <main v-if="route.name === 'home'" class="main frame home-page">
    <section class="home-overview" aria-labelledby="home-tagline">
      <h1 id="home-tagline" class="home-tagline">{{ tagline }}</h1>
      <div v-if="guest" class="home-auth">
        <button class="text-button" type="button" @click="go('login')">{{ l('登录', 'Sign in') }}</button>
        <button class="text-button" type="button" @click="go('register')">{{ l('注册', 'Register') }}</button>
      </div>
      <dl v-else class="metrics" :aria-busy="remoteSummary.busy.value && !server.home">
        <div v-for="metric in metrics" :key="metric.id" class="metric" :class="'metric-' + metric.id">
          <dt>{{ metric.label }}</dt>
          <dd>
            <button v-if="metric.id === 'active'" class="active-count" type="button" :aria-label="metric.label + ' ' + metric.value" @click="go('rental-records', 'active')">
              {{ metric.value }} <AppIcon name="chevron" />
            </button>
            <span v-else>{{ metric.value }}</span>
          </dd>
          <dd v-if="metric.id === 'total'" class="metric-actions">
            <button class="button button-primary" type="button" @click="go('deposit')">{{ t('deposit') }}</button>
            <button class="button button-secondary" type="button" @click="go('withdraw')">{{ t('withdraw') }}</button>
          </dd>
        </div>
      </dl>
      <LoadState v-if="remoteSummary.error.value" :error="remoteSummary.error.value" @retry="remoteSummary.reload" />
    </section>

    <section class="projects" aria-labelledby="projects-heading">
      <div class="projects-toolbar">
        <h2 id="projects-heading">{{ t('projects') }}</h2>
        <button class="home-guide" type="button" @click="go('rental-guide')"><AppIcon name="info" />{{ l('如何出租', 'How it works') }}</button>
      </div>
      <LoadState v-if="live" :busy="!visibleRentals.length && projectBusy" :error="projectError" @retry="reloadProjects" />
      <EmptyState v-if="live && remoteShowcase.data.value && !projectBusy && !visibleRentals.length && !projectError"
        :message="l('暂无出租项目', 'No rental projects to display')" :action-label="t('support')" @action="go('support')" />
      <div class="project-list">
        <article v-for="project in visibleRentals" :key="project.id" class="project-card">
          <header class="project-header">
            <span v-if="project.iconUrl" class="project-icon" :class="project.tone"><img class="app-icon" :src="project.iconUrl" alt="" /></span>
            <div class="project-details">
              <h3>{{ projectName(project) }}</h3>
              <p v-if="project.description?.text" class="muted small">{{ project.description.text }}</p>
              <dl class="project-facts">
                <div><dt>{{ t('cost') }}<span aria-hidden="true">{{ l('：', ':') }}</span></dt><dd>{{ money(project.cost) }}</dd></div>
                <div><dt>{{ t('daily') }}<span aria-hidden="true">{{ l('：', ':') }}</span></dt><dd>{{ money(project.daily) }}</dd></div>
                <div><dt>{{ t('days') }}<span aria-hidden="true">{{ l('：', ':') }}</span></dt><dd>{{ project.days }} {{ t('unit') }}</dd></div>
              </dl>
            </div>
          </header>
          <footer class="project-footer">
            <dl class="project-highlights">
              <div>
                <dt>{{ t('projectTotal') }}</dt>
                <dd>{{ money(projectTotal(project)) }}</dd>
              </div>
              <div>
                <dt>{{ t('profit') }}</dt>
                <dd class="project-rate">{{ profit(project) }}</dd>
              </div>
            </dl>
            <span v-if="project.open === false" class="project-preview">{{ l('仅展示', 'Preview only') }}</span>
            <button v-else class="button button-secondary rent-button" type="button" :aria-label="l('出租账号', 'Rent out account') + ' · ' + projectName(project)" @click="go('rent', project.id)">
              {{ l('出租账号', 'Rent out') }}
            </button>
          </footer>
        </article>
      </div>
    </section>

  </main>

  <main v-else class="main frame" :class="{ 'standalone-page': !rootPage }">
    <AuthPages v-if="authPage" :key="route.name + '/' + route.id" :country-hint="authCountry" @language="languageOpen = true" />
    <section v-else-if="route.name === 'rental-guide'" class="page-stack">
      <PageTitle :title="l('如何出租', 'How it works')" />
      <article class="detail-document">
        <ol class="rental-guide-steps">
          <li>{{ l('选择开放的项目，核对每日收益和收益周期。', 'Choose an open project and check its daily earnings and rental period.') }}</li>
          <li>{{ l('填写账号资料，阅读租赁条款并提交申请。', 'Enter your account details, read the rental terms, and submit an application.') }}</li>
          <li>{{ l('审核通过后，于次日 12:00（新加坡时间）发放首笔租金。', 'After approval, the first payout arrives at noon the next day (Singapore time).') }}</li>
        </ol>
        <p class="inline-message">{{ l('项目卡中的账号成本是参考值，申请时无需支付这笔金额。', 'The account cost is a reference value. You do not pay this amount to apply.') }}</p>
      </article>
    </section>
    <component v-else :is="routeComponents[route.name]" :key="route.name + '/' + route.id" />
  </main>

  <nav v-if="rootPage" class="bottom-bar" :aria-label="l('主导航', 'Main navigation')">
    <div class="bottom-inner frame">
      <button v-for="item in navigation" :key="item.id" type="button" class="nav-item"
        :class="{ current: item.id === route.name, 'nav-shop': item.id === 'shop' }"
        :aria-current="item.id === route.name ? 'page' : undefined" @click="go(item.id)">
        <span class="nav-icon"><MenuIcon :name="item.icon" /></span>
        <span>{{ t(item.id) }}</span>
      </button>
    </div>
  </nav>

  <DialogSheet v-if="languageOpen" :title="t('language')" @close="languageOpen = false">
    <p v-if="localeError" class="inline-message danger" role="alert">{{ localeError }}</p>
    <div class="language-options">
      <button v-for="language in languages" :key="language.code" type="button" :aria-pressed="locale === language.code" :disabled="localePending"
        @click="selectLanguage(language.code)">
        {{ language.label }} <AppIcon v-if="locale === language.code" name="check" />
      </button>
    </div>
  </DialogSheet>
  <div v-if="notice" class="notice" role="status">{{ notice }}</div>
</template>

<style src="./home-neon.css"></style>
