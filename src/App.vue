<script setup>
import { computed, defineAsyncComponent, onMounted, onUnmounted, provide, ref, watch } from 'vue'
import AppIcon from './AppIcon.vue'
import DialogSheet from './DialogSheet.vue'
import LoadState from './LoadState.vue'
import { navigation, rentals, shortcuts } from './demo-home.js'
import { demo } from './demo-platform.js'
import { api, live, liveRental, server, signedIn, updateServerBalance, useRemote } from './member-api.js'

const AccountPages = defineAsyncComponent(() => import('./AccountPages.vue'))
const EngagementPages = defineAsyncComponent(() => import('./EngagementPages.vue'))
const FundsPages = defineAsyncComponent(() => import('./FundsPages.vue'))
const InvestmentPages = defineAsyncComponent(() => import('./InvestmentPages.vue'))
const RentalPages = defineAsyncComponent(() => import('./RentalPages.vue'))

const builtInLanguages = [
  { code: 'zh-CN', label: '简体中文' },
  { code: 'en', label: 'English' },
]

const { locale, l, t, route, go, balance, local, dollars: money, activeRentals, today, totalEarned, notice } = demo
const languages = computed(() => live && server.languages.length ? server.languages : builtInLanguages)
const languageLabel = computed(() => languages.value.find(({ code }) => code === locale.value)?.label ?? locale.value)
const projectName = (project) => local(project.name)
const projectTotal = (project) => project.daily * project.days
const profit = (project) => live ? (project.returnPercent == null ? '—' : project.returnPercent + '%') : project.cost ? ((projectTotal(project) - project.cost) * 100 / project.cost).toFixed(0) + '%' : '—'

const languageOpen = ref(false)
const rentalGuideOpen = ref(false)
const projectOrder = ref('default')
provide('openLanguage', () => { languageOpen.value = true })
const localePending = ref(false)
const localeError = ref('')
const rootPage = computed(() => navigation.some((item) => item.id === route.value.name))
const guest = computed(() => live && !signedIn.value)
const memberHomeLanguage = () => route.value.name === 'home' && signedIn.value ? locale.value : null
const remoteBalance = useRemote(memberHomeLanguage, updateServerBalance)
const remoteHome = useRemote(memberHomeLanguage, async (language) => {
  const projects = await api('rentals/projects', { query: { language } })
  return projects.map(liveRental)
})
const remoteShowcase = useRemote(() => route.value.name === 'home' ? locale.value : null, async (language) => {
  const projects = await api('rentals/showcase', { query: { language } })
  return projects.map(liveRental)
})
const visibleRentals = computed(() => {
  const projects = live ? [...(remoteHome.data.value ?? []), ...(remoteShowcase.data.value ?? [])] : [...rentals]
  return projects.sort((a, b) => {
    const availability = Number(a.open === false) - Number(b.open === false)
    if (availability) return availability
    if (projectOrder.value === 'daily') return b.daily - a.daily
    if (projectOrder.value === 'period') return a.days - b.days
    return 0
  })
})
const projectBusy = computed(() => remoteHome.busy.value || remoteShowcase.busy.value)
const projectError = computed(() => remoteHome.error.value || remoteShowcase.error.value)
const tagline = computed(() => server.home?.tagline?.text || t('intro'))
function reloadProjects() {
  remoteHome.reload()
  remoteShowcase.reload()
}
const metrics = computed(() => [
  { id: 'active', icon: 'layers', tone: 'violet', value: live ? server.home?.active_rental_count ?? '—' : activeRentals.value.length },
  { id: 'today', icon: 'trend', tone: 'mint', value: live && !server.home ? '—' : '+' + demo.money(live ? server.home.today_income_cents : today.value) },
  { id: 'total', icon: 'coins', tone: 'blue', value: live && !server.home ? '—' : demo.money(live ? server.home.total_income_cents : totalEarned.value) },
])
const routeComponents = {
  rent: RentalPages, 'rental-records': RentalPages, terms: RentalPages,
  invest: InvestmentPages, 'investment-records': InvestmentPages,
  events: EngagementPages, team: EngagementPages, agents: EngagementPages, egg: EngagementPages,
  help: EngagementPages, article: EngagementPages, support: EngagementPages,
  deposit: FundsPages, withdraw: FundsPages, 'payout-account': FundsPages, 'payout-edit': FundsPages, ledger: FundsPages,
  profile: AccountPages, about: AccountPages, security: AccountPages, password: AccountPages, login: AccountPages, register: AccountPages,
}

async function selectLanguage(code, close = true) {
  localePending.value = true
  localeError.value = ''
  try {
    if (live) server.languagePack = (await api('languages/' + encodeURIComponent(code) + '/pack')).messages
    locale.value = code
    if (close) languageOpen.value = false
  } catch {
    localeError.value = l('语言加载失败，请重试', 'Could not load the language. Try again.')
  } finally { localePending.value = false }
}

let poll
let pollingDeposits = false
async function monitorDeposits() {
  if (!signedIn.value || pollingDeposits) return
  pollingDeposits = true
  try {
    const source = route.value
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
      if (source.name === 'deposit' && route.value === source) demo.back()
      if (route.value.name === 'home') remoteBalance.reload()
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
    await selectLanguage(config.languages.some((item) => item.code === locale.value) ? locale.value : config.default, false)
  } catch { /* Keep the built-in language available until discovery can be retried. */ }
  await monitorDeposits()
  poll = setInterval(() => {
    monitorDeposits()
    if (route.value.name === 'home' && locale.value !== 'zh-CN') {
      remoteBalance.reload()
      reloadProjects()
    }
  }, 15000)
})
onUnmounted(() => clearInterval(poll))
</script>

<template>
  <header v-if="route.name === 'home'" class="topbar">
    <div class="topbar-inner frame">
      <button class="brand" type="button" @click="go('home')">
        <span class="brand-mark"><AppIcon name="logo" /></span>
        <span>{{ t('brand') }}</span>
      </button>
      <button class="language-button" type="button" :aria-label="t('language')" @click="languageOpen = true">
        <AppIcon name="globe" />
        <span>{{ languageLabel }}</span>
        <AppIcon name="down" class="language-chevron" />
      </button>
    </div>
  </header>

  <main v-if="route.name === 'home'" class="main frame home-page">
    <section v-if="guest" class="welcome-card" aria-labelledby="welcome-heading">
      <div>
        <h1 id="welcome-heading">{{ l('出租闲置账号', 'Rent out your accounts') }}</h1>
        <p>{{ tagline }}</p>
        <button class="home-guide" type="button" @click="rentalGuideOpen = true"><AppIcon name="info" />{{ l('如何出租', 'How it works') }}</button>
      </div>
      <div class="balance-actions">
        <button class="button button-primary" type="button" @click="go('register')">{{ l('注册', 'Register') }}</button>
        <button class="button button-secondary" type="button" @click="go('login')">{{ l('登录', 'Sign in') }}</button>
      </div>
    </section>
    <section v-else class="balance-card" :aria-label="t('balance')" :aria-busy="remoteBalance.busy.value && !server.home">
      <div class="balance-overview">
        <div class="balance-details">
          <div class="balance-label"><AppIcon name="wallet" />{{ t('balance') }}</div>
          <div class="balance-value">{{ live && !server.home ? '—' : demo.money(balance) }} <span>USD</span></div>
        </div>
        <div class="balance-actions">
          <button class="button button-primary" type="button" @click="go('deposit')"><AppIcon name="deposit" />{{ t('deposit') }}</button>
          <button class="button button-secondary" type="button" @click="go('withdraw')"><AppIcon name="withdraw" />{{ t('withdraw') }}</button>
        </div>
      </div>

      <dl class="metrics">
        <div v-for="metric in metrics" :key="metric.id" class="metric">
          <dt><span class="metric-icon" :class="metric.tone"><AppIcon :name="metric.icon" /></span>{{ t(metric.id) }}</dt>
          <dd>
            <button v-if="metric.id === 'active'" class="active-count" type="button" :aria-label="t('active') + ' ' + metric.value" @click="go('rental-records', 'active')">
              {{ metric.value }} <AppIcon name="chevron" />
            </button>
            <span v-else :class="{ positive: metric.id === 'today' }">{{ metric.value }}</span>
          </dd>
        </div>
      </dl>
      <LoadState v-if="remoteBalance.error.value" :error="remoteBalance.error.value" @retry="remoteBalance.reload" />
    </section>

    <section class="projects" aria-labelledby="projects-heading">
      <div class="projects-toolbar">
        <component :is="guest ? 'h2' : 'h1'" id="projects-heading">{{ t('projects') }}</component>
        <select v-if="visibleRentals.length > 1" v-model="projectOrder" class="project-order" :aria-label="l('出租项目排序', 'Sort rental projects')">
          <option value="default">{{ l('默认排序', 'Default order') }}</option>
          <option value="daily">{{ l('每日收益优先', 'Daily earnings') }}</option>
          <option value="period">{{ l('短周期优先', 'Shortest period') }}</option>
        </select>
      </div>
      <LoadState v-if="live" :busy="!visibleRentals.length && projectBusy" :error="projectError" @retry="reloadProjects" />
      <p v-if="live && remoteShowcase.data.value && !projectBusy && !visibleRentals.length && !projectError" class="empty-state">{{ l('暂无出租项目', 'No rental projects to display') }}</p>
      <div class="project-list">
        <article v-for="project in visibleRentals" :key="project.id" class="project-card">
          <header class="project-header">
            <span class="project-icon" :class="project.tone"><img v-if="project.iconUrl" class="app-icon" :src="project.iconUrl" alt="" /><AppIcon v-else :name="project.icon" /></span>
            <div class="project-details">
              <div class="project-title">
                <component :is="guest ? 'h3' : 'h2'">{{ projectName(project) }}</component>
                <span v-if="project.open === false" class="project-preview">{{ l('仅展示', 'Preview only') }}</span>
              </div>
              <dl class="project-highlights">
                <div>
                  <dt>{{ t('projectTotal') }}</dt>
                  <dd>{{ money(projectTotal(project)) }} <small>USD</small></dd>
                </div>
                <div>
                  <dt>{{ t('profit') }}</dt>
                  <dd class="project-rate">{{ profit(project) }}</dd>
                </div>
              </dl>
            </div>
          </header>
          <dl class="project-facts">
            <div><dt>{{ t('cost') }}</dt><dd>{{ money(project.cost) }}</dd></div>
            <div><dt>{{ t('daily') }}</dt><dd>{{ money(project.daily) }}</dd></div>
            <div><dt>{{ t('days') }}</dt><dd>{{ project.days }} {{ t('unit') }}</dd></div>
          </dl>
          <button v-if="project.open !== false" class="button button-primary rent-button" type="button" @click="go('rent', project.id)">{{ l('申请出租', 'Apply to rent out') }}</button>
        </article>
      </div>
    </section>

    <div v-if="!guest" class="member-guide">
      <p>{{ tagline }}</p>
      <button class="home-guide" type="button" @click="rentalGuideOpen = true"><AppIcon name="info" />{{ l('如何出租', 'How it works') }}</button>
    </div>

    <nav class="shortcut-list" :aria-label="l('快捷入口', 'Quick links')">
      <button v-for="shortcut in shortcuts" :key="shortcut.id" type="button" class="shortcut" @click="go(shortcut.id)">
        <span class="shortcut-icon" :class="shortcut.tone"><AppIcon :name="shortcut.icon" /></span>
        <span>{{ t(shortcut.id) }}</span>
      </button>
    </nav>
  </main>

  <main v-else class="main frame" :class="{ 'standalone-page': !rootPage }">
    <component :is="routeComponents[route.name]" :key="route.name + '/' + route.id" />
  </main>

  <nav v-if="rootPage" class="bottom-bar" :aria-label="l('主导航', 'Main navigation')">
    <div class="bottom-inner frame">
      <button v-for="item in navigation" :key="item.id" type="button" class="nav-item"
        :class="{ current: item.id === route.name }"
        :aria-current="item.id === route.name ? 'page' : undefined" @click="go(item.id)">
        <span class="nav-icon"><AppIcon :name="item.icon" /></span>
        <span>{{ t(item.id) }}</span>
      </button>
    </div>
  </nav>

  <DialogSheet v-if="rentalGuideOpen" :title="l('如何出租', 'How it works')" @close="rentalGuideOpen = false">
    <ol class="rental-guide-steps">
      <li>{{ l('选择开放的项目，核对每日收益和收益周期。', 'Choose an open project and check its daily earnings and rental period.') }}</li>
      <li>{{ l('填写账号资料，阅读租赁条款并提交申请。', 'Enter your account details, read the rental terms, and submit an application.') }}</li>
      <li>{{ l('审核通过后，于次日 12:00（新加坡时间）发放首笔租金。', 'After approval, the first payout arrives at noon the next day (Singapore time).') }}</li>
    </ol>
    <p class="inline-message">{{ l('项目卡中的账号成本是参考值，申请时无需支付这笔金额。', 'The account cost is a reference value. You do not pay this amount to apply.') }}</p>
  </DialogSheet>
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
