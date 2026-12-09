<script setup>
import PublishedGuide from './PublishedGuide.vue'
import { computed, defineAsyncComponent, onMounted, onUnmounted, provide, ref, shallowReactive, watch } from 'vue'
import AppIcon from './AppIcon.vue'
import BrandWordmark from './BrandWordmark.vue'
import AnnouncementPopups from './AnnouncementPopups.vue'
import DialogSheet from './DialogSheet.vue'
import LoadState from './LoadState.vue'
import MenuIcon from './MenuIcon.vue'
import PageTitle from './PageTitle.vue'
import { languageForCountry } from './auth-region.js'
import EmptyState from './EmptyState.vue'
import { navigation, rentals } from './demo-home.js'
import { demo } from './demo-platform.js'
import { api, live, liveRental, pageCopyKey, server, signedIn, updateServerBalance, useRemote } from './member-api.js'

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
const passwordUpdated = ref(false)
const depositReceipt = ref(null)
const localePending = ref(false)
const localeError = ref('')
const localeReady = ref(!live)
const localeBlocking = ref(false)
const localeOverlay = ref(null)
const routeViewPending = ref(false)
const hasShownPage = ref(false)
const showPageCopyMask = ref(false)
const bootstrapEnglish = locale.value !== 'zh-CN'
watch(localeOverlay, (overlay) => overlay?.showModal(), { flush: 'post' })
const authPage = computed(() => ['login', 'register'].includes(route.value.name))
const authCountry = ref('')
let authCountryRequest
let languageManuallySelected = localStorage.getItem('rental-language-manual') === '1'
let languageRequest = 0
let activePackVersion = null
let activeFallbackPackVersion = null
const fallbackPackVersion = () => server.languages.find(({ code }) => code === 'zh-CN')?.pack_version ?? null
const authLanguage = () => !languageManuallySelected && authCountry.value
  ? languageForCountry(authCountry.value, languages.value)
  : ''
const rootPage = computed(() => navigation.some((item) => item.id === route.value.name))
const guest = computed(() => live ? !signedIn.value : !demo.state.signedIn)
const pageRouteKey = computed(() => route.value.name === 'home' ? 'home/' : route.value.name + '/' + route.value.id)
const pageRequests = shallowReactive(new Set())
function registerPageRequest(entry, routeKey = pageRouteKey.value) {
  const request = { ...entry, routeKey }
  pageRequests.add(request)
  return () => pageRequests.delete(request)
}
const pageLocale = () => locale.value
provide(pageCopyKey, { register: registerPageRequest, locale: pageLocale })
const homePageCopy = {
  register: (entry) => registerPageRequest(entry, 'home/'),
  locale: pageLocale,
}
const currentPageRequests = computed(() => [...pageRequests].filter(({ routeKey }) => routeKey === pageRouteKey.value))
const failedPageRequests = computed(() => currentPageRequests.value.filter(({ status }) =>
  status.value?.language === locale.value && status.value.state === 'error'))
const homeLanguage = () => localeReady.value && route.value.name === 'home' ? locale.value : null
const memberHomeLanguage = () => signedIn.value ? homeLanguage() : null
const remoteSummary = useRemote(memberHomeLanguage, updateServerBalance, { pageCopy: homePageCopy })
const remoteTagline = useRemote(homeLanguage, async (language) => {
  const { home } = await api('content', { query: { language } })
  const { text, translation_status: status } = home.tagline
  const localized = status === 'translated' || (language === 'zh-CN' && status === 'source')
  return { language, text: localized ? text : '' }
}, { pageCopy: homePageCopy })
const remoteShowcase = useRemote(homeLanguage, async (language) => {
  const projects = await api('rentals/showcase', { query: { language } })
  return { language, projects: projects.map(liveRental) }
}, { pageCopy: homePageCopy })
const showcase = computed(() => remoteShowcase.data.value?.language === locale.value ? remoteShowcase.data.value : null)
const visibleRentals = computed(() => live ? (showcase.value?.projects ?? []) : rentals)
const projectBusy = computed(() => remoteShowcase.busy.value)
const projectError = computed(() => remoteShowcase.error.value)
const homeTagline = computed(() => remoteTagline.data.value?.language === locale.value ? remoteTagline.data.value : null)
const pageCopyReady = computed(() => localeReady.value && !routeViewPending.value &&
  currentPageRequests.value.every(({ status }) => status.value?.language === locale.value && status.value.state === 'ready'))
const pageCopyError = computed(() => !localeReady.value ? Boolean(localeError.value) : failedPageRequests.value.length > 0)
const pageCopyBlocked = computed(() => !pageCopyReady.value || localeBlocking.value)
const immediatePageCopyMask = computed(() => !hasShownPage.value || localeBlocking.value || pageCopyError.value)

watch([pageCopyReady, localePending], ([ready, pending]) => {
  if (!ready || pending) return
  localeBlocking.value = false
  hasShownPage.value = true
}, { flush: 'post' })

watch([pageCopyBlocked, immediatePageCopyMask], ([blocked, immediate], _, onCleanup) => {
  if (!blocked || immediate) {
    showPageCopyMask.value = blocked
  } else if (!showPageCopyMask.value) {
    const timer = setTimeout(() => { showPageCopyMask.value = true }, 200)
    onCleanup(() => clearTimeout(timer))
  }
}, { immediate: true })
const tagline = computed(() => live ? homeTagline.value?.text
  : l('出租你的账号，获得超高收益', 'Rent out your accounts and earn high returns'))

function retryPageCopy() {
  if (!localeReady.value) return loadInitialLanguage()
  return Promise.all(failedPageRequests.value.map(({ retry }) => retry()))
}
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
  shop: ShopPages, 'shop-product': ShopPages, 'shop-orders': ShopPages, 'shop-rent': RentalPages,
  events: EngagementPages, team: EngagementPages, agents: EngagementPages, egg: EngagementPages,
  'team-guide': EngagementPages, 'agent-rules': EngagementPages, 'egg-rules': EngagementPages,
  help: EngagementPages, article: EngagementPages, 'payout-guide': EngagementPages, support: EngagementPages,
  deposit: FundsPages, 'deposit-records': FundsPages, withdraw: FundsPages, 'withdrawal-records': FundsPages, 'payout-account': FundsPages, 'payout-edit': FundsPages, ledger: FundsPages,
  profile: AccountPages, about: AccountPages, security: AccountPages, password: AccountPages, 'payment-password': AccountPages,
}

const activePageComponent = computed(() => authPage.value ? AuthPages : routeComponents[route.value.name])
watch(pageRouteKey, () => {
  routeViewPending.value = live && Boolean(activePageComponent.value)
}, { immediate: true, flush: 'sync' })

async function selectLanguage(code, { manual = false, blocking = manual } = {}) {
  const request = ++languageRequest
  if (manual) languageManuallySelected = true
  localePending.value = true
  localeBlocking.value = blocking
  localeError.value = ''
  try {
    const fallbackVersion = fallbackPackVersion()
    const pack = live ? await api('languages/' + encodeURIComponent(code) + '/pack', { anonymous: true }) : null
    if (request !== languageRequest) return
    if (live) {
      if (!pack?.messages || typeof pack.messages !== 'object' || Array.isArray(pack.messages) || !Object.keys(pack.messages).length) {
        throw new Error('Empty language pack')
      }
      server.languagePack = pack.messages
      activePackVersion = pack.version
      activeFallbackPackVersion = fallbackVersion
    }
    locale.value = code
    localeReady.value = true
    if (manual) {
      localStorage.setItem('rental-language-manual', '1')
      languageOpen.value = false
    }
  } catch {
    if (request === languageRequest) localeError.value = l('语言加载失败，请重试', 'Could not load the language. Try again.')
  } finally {
    if (request === languageRequest) localePending.value = false
  }
}

function loadAuthCountry() {
  authCountryRequest ??= api('auth/region').then(({ country }) => {
    authCountry.value = country ?? ''
  }).catch(() => {})
  return authCountryRequest
}

watch(authPage, async (active) => {
  if (!active || !live || languageManuallySelected) return
  const wasReady = localeReady.value
  await loadAuthCountry()
  if (!wasReady || !authPage.value || localePending.value) return
  const suggested = authLanguage()
  if (suggested && suggested !== locale.value) await selectLanguage(suggested, { blocking: true })
}, { immediate: true })

async function loadInitialLanguage() {
  localeError.value = ''
  try {
    const config = await api('languages', { anonymous: true })
    server.languages = config.languages
    if (authPage.value && !languageManuallySelected) await loadAuthCountry()
    const defaultLanguage = config.languages.some((item) => item.code === locale.value) ? locale.value : config.default
    await selectLanguage((authPage.value && authLanguage()) || defaultLanguage)
  } catch {
    localeError.value = l('语言加载失败，请重试', 'Could not load the language. Try again.')
  }
}

let poll
async function refreshLanguagePack() {
  if (!localeReady.value || localePending.value || localeBlocking.value) return
  try {
    const config = await api('languages', { anonymous: true })
    server.languages = config.languages
    const language = config.languages.find((item) => item.code === locale.value)
    if (!localePending.value && (language?.pack_version !== activePackVersion || fallbackPackVersion() !== activeFallbackPackVersion)) {
      const code = language?.code ?? config.default
      await selectLanguage(code, { blocking: code !== locale.value })
    }
  } catch { /* Keep the currently loaded language during a transient outage. */ }
}
let pollingDeposits = false
watch(() => route.value.name, (name) => {
  if (name !== 'deposit') depositReceipt.value = null
})

async function monitorDeposits() {
  if (!signedIn.value || pollingDeposits) return
  pollingDeposits = true
  try {
    const session = sessionStorage.getItem('rental-api-session')
    let cursor = sessionStorage.getItem('rental-deposit-cursor')
    let hasMore = false
    let amount = 0
    let creditedAt = 0
    const methods = new Set()
    do {
      const result = await api('deposits/status', { query: { after: cursor } })
      if (!signedIn.value || sessionStorage.getItem('rental-api-session') !== session) return
      cursor = String(result.cursor)
      sessionStorage.setItem('rental-deposit-cursor', cursor)
      server.balance = result.balance_cents
      hasMore = result.has_more
      for (const credit of result.credited) {
        amount += credit.amount_cents
        creditedAt = Math.max(creditedAt, Date.parse(credit.credited_at) || 0)
        if (credit.token && credit.network) methods.add(`${credit.token} · ${credit.network}`)
      }
    } while (hasMore)
    if (amount) {
      if (route.value.name === 'deposit') {
        const previous = depositReceipt.value
        depositReceipt.value = {
          amount: (previous?.amount ?? 0) + amount,
          balance: server.balance,
          creditedAt: Math.max(previous?.creditedAt ?? 0, creditedAt),
          methods: [...new Set([...(previous?.methods ?? []), ...methods])],
        }
      } else demo.notify(l('充值已到账 ', 'Deposit credited ') + '+' + demo.money(amount) + ' USD')
      if (route.value.name === 'home') remoteSummary.reload()
    }
  } catch { /* Transient polling errors retry on the next cycle. */ }
  finally { pollingDeposits = false }
}
watch(signedIn, (value) => { if (live && value) monitorDeposits() })
onMounted(() => {
  if (!live) return
  void loadInitialLanguage()
  void monitorDeposits()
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
  <dialog v-if="showPageCopyMask" ref="localeOverlay" class="language-loading-mask"
    :aria-label="bootstrapEnglish ? 'Loading page text' : '加载页面文案'" @cancel.prevent>
    <div class="language-loading-panel">
      <template v-if="!pageCopyReady && pageCopyError">
        <p role="alert">{{ bootstrapEnglish ? 'Could not load page text.' : '页面文案加载失败。' }}</p>
        <button type="button" class="button button-secondary" @click="retryPageCopy">
          {{ bootstrapEnglish ? 'Retry' : '重试' }}
        </button>
        <button v-if="localeReady && route.name !== 'home'" type="button" class="button button-secondary" @click="demo.back()">
          {{ l('返回', 'Back') }}
        </button>
      </template>
      <div v-else class="language-loading-spinner" role="status" :aria-label="bootstrapEnglish ? 'Loading' : '加载中'"></div>
    </div>
  </dialog>
  <template v-if="localeReady">
  <AnnouncementPopups v-if="live && pageCopyReady && !localeBlocking && route.name === 'home'" />
  <header v-if="route.name === 'home'" class="topbar">
    <div class="topbar-inner frame">
      <button class="brand" type="button" :aria-label="t('brand') + ' · ' + t('home')" @click="go('home')">
        <BrandWordmark />
      </button>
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

  <main v-if="route.name === 'home'" class="main frame home-page"
    :class="{ 'page-copy-waiting': pageCopyBlocked }" :inert="pageCopyBlocked">
    <section class="home-overview" :aria-labelledby="tagline ? 'home-tagline' : undefined">
      <h1 v-if="tagline" id="home-tagline" class="home-tagline">{{ tagline }}</h1>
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
      <EmptyState v-if="live && showcase && !projectBusy && !visibleRentals.length && !projectError"
        :message="l('暂无出租账号', 'No accounts to rent out')" :action-label="t('support')" @action="go('support')" />
      <div class="project-list">
        <article v-for="project in visibleRentals" :key="project.id" class="project-card">
          <header class="project-header">
            <span v-if="project.iconUrl" class="project-icon" :class="project.tone"><img class="app-icon" :src="project.iconUrl" alt="" /></span>
            <div class="project-details">
              <h3>{{ projectName(project) }}</h3>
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

  <main v-else class="main frame"
    :class="{ 'standalone-page': !rootPage, 'page-copy-waiting': pageCopyBlocked }" :inert="pageCopyBlocked">
    <section v-if="route.name === 'rental-guide'" class="page-stack">
      <PageTitle :title="l('如何出租', 'How it works')" />
      <article class="detail-document">
        <PublishedGuide slug="rental">
          <ol class="rental-guide-steps">
            <li>{{ l('选择开放的项目，核对每日收益和收益周期。', 'Choose an open project and check its daily earnings and rental period.') }}</li>
            <li>{{ l('填写账号资料，阅读租赁条款并提交申请。', 'Enter your account details, read the rental terms, and submit an application.') }}</li>
            <li>{{ l('审核通过后，于次日 12:00（新加坡时间）发放首笔租金。', 'After approval, the first payout arrives at noon the next day (Singapore time).') }}</li>
          </ol>
          <p class="inline-message">{{ l('项目卡中的账号成本是参考值，申请时无需支付这笔金额。', 'The account cost is a reference value. You do not pay this amount to apply.') }}</p>
        </PublishedGuide>
      </article>
    </section>
    <Suspense v-else :key="pageRouteKey" @resolve="routeViewPending = false">
      <component :is="activePageComponent" :key="pageRouteKey"
        v-bind="authPage ? { countryHint: authCountry } : {}"
        v-on="authPage ? { language: () => languageOpen = true } : route.name === 'deposit' ? { depositCheckCredited: monitorDeposits } : route.name === 'password' ? { passwordUpdated: () => passwordUpdated = true } : {}" />
    </Suspense>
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

  <DialogSheet v-if="passwordUpdated && route.name === 'login'" class="password-success-sheet" :title="l('密码已修改', 'Password updated')" @close="passwordUpdated = false">
    <template #heading><span class="password-success-icon"><AppIcon name="check" /></span>{{ l('密码已修改', 'Password updated') }}</template>
    <p>{{ l('请使用新密码重新登录', 'Sign in again with your new password') }}</p>
    <button type="button" class="button button-primary full" @click="passwordUpdated = false">{{ l('重新登录', 'Sign in again') }}</button>
  </DialogSheet>

  <DialogSheet v-if="depositReceipt" class="deposit-credit-dialog" :title="l('充值已到账', 'Deposit credited')" @close="depositReceipt = null">
    <template #heading>
      <span class="deposit-credit-heading">
        <span class="deposit-credit-badge" aria-hidden="true"><AppIcon name="deposit" /><span class="deposit-credit-check"><AppIcon name="check" /></span></span>
        <span>
          {{ l('充值已到账', 'Deposit credited') }}
          <span v-if="depositReceipt.creditedAt" class="deposit-credit-time">{{ demo.dateTime(depositReceipt.creditedAt) }}</span>
        </span>
      </span>
    </template>
    <div class="deposit-credit-total">
      <p>{{ l('入账金额', 'Amount credited') }}</p>
      <p class="deposit-credit-amount"><bdi>+{{ demo.money(depositReceipt.amount) }}</bdi> <small>USD</small></p>
    </div>
    <dl class="deposit-credit-details">
      <div v-if="depositReceipt.methods.length"><dt>{{ l('代币 / 网络', 'Token / Network') }}</dt><dd>{{ depositReceipt.methods.join(' / ') }}</dd></div>
      <div><dt>{{ t('balance') }}</dt><dd class="deposit-credit-balance">{{ demo.money(depositReceipt.balance) }}</dd></div>
    </dl>
    <div class="deposit-credit-actions">
      <button type="button" class="button button-secondary" @click="depositReceipt = null">{{ l('取消', 'Cancel') }}</button>
      <button type="button" class="button button-primary" @click="depositReceipt = null; go('shop')">{{ l('购买', 'Buy') }}</button>
    </div>
  </DialogSheet>

  <DialogSheet v-if="languageOpen" :title="t('language')" @close="languageOpen = false">
    <p v-if="localeError" class="inline-message danger" role="alert">{{ localeError }}</p>
    <div class="language-options">
      <button v-for="language in languages" :key="language.code" type="button" :aria-pressed="locale === language.code" :disabled="localePending"
        @click="selectLanguage(language.code, { manual: true })">
        <bdi :lang="language.code">{{ language.label }}</bdi> <AppIcon v-if="locale === language.code" name="check" />
      </button>
    </div>
  </DialogSheet>
  <div v-if="notice" class="notice" role="status">{{ notice }}</div>
  </template>
</template>

<style src="./home-neon.css"></style>

<style scoped>
.page-copy-waiting { visibility: hidden; }
:global(#app:has(> .language-loading-mask) > :not(.language-loading-mask)) { visibility: hidden; }
.language-loading-mask[open] {
  position: fixed;
  inset: 0;
  display: grid;
  place-items: center;
  width: 100%;
  height: 100%;
  max-width: none;
  max-height: none;
  margin: 0;
  padding: var(--gutter);
  border: 0;
  color: inherit;
  background: var(--page);
}
.language-loading-mask::backdrop { background: var(--sheet-overlay); }
.language-loading-panel {
  display: grid;
  justify-items: center;
  gap: 12px;
  padding: 18px;
  border-radius: 16px;
  background: var(--surface);
  box-shadow: 0 10px 36px rgb(0 0 0 / 28%);
  text-align: center;
}
.language-loading-spinner {
  width: 34px;
  aspect-ratio: 1;
  border: 3px solid var(--line);
  border-top-color: var(--accent-text);
  border-radius: 50%;
  animation: language-loading-spin .8s linear infinite;
}
@keyframes language-loading-spin { to { transform: rotate(360deg); } }
@media (prefers-reduced-motion: reduce) {
  .language-loading-spinner { animation: none; }
}
.sheet.deposit-credit-dialog {
  border-radius: 24px 24px 0 0;
  border-color: var(--secondary-line);
  border-bottom: 0;
  box-shadow: 0 -16px 40px -10px rgb(0 0 0 / .45);
  animation: deposit-receipt-in .3s cubic-bezier(.2, .9, .3, 1) both;
}
.deposit-credit-dialog :deep(.sheet-body) { padding-top: 8px; }
.deposit-credit-dialog :deep(.sheet-body)::before {
  display: block;
  width: 36px;
  height: 4px;
  margin: 0 auto 12px;
  border-radius: 99px;
  background: var(--secondary-line);
  content: '';
}
.deposit-credit-dialog :deep(.sheet-header) { padding: 0; }
.deposit-credit-dialog :deep(.sheet-header h2) { min-width: 0; font-size: 16px; line-height: 1.3; }
.deposit-credit-dialog :deep(.sheet-close) { border-radius: 50%; background: transparent; }
.deposit-credit-dialog :deep(.sheet-close:hover) { background: var(--secondary-surface); }
.deposit-credit-heading { display: flex; align-items: center; gap: 12px; }
.deposit-credit-badge {
  position: relative;
  display: grid;
  flex: none;
  width: 40px;
  height: 40px;
  place-items: center;
  border-radius: 50%;
  background: #26a17b;
}
.deposit-credit-badge > .app-icon { width: 21px; height: 21px; filter: brightness(0) invert(1); }
.deposit-credit-check {
  position: absolute;
  inset: auto -3px -3px auto;
  display: grid;
  width: 18px;
  height: 18px;
  place-items: center;
  border: 2px solid var(--surface);
  border-radius: 50%;
  background: var(--accent);
}
.deposit-credit-check .app-icon { width: 10px; height: 10px; filter: var(--primary-icon-filter); }
.deposit-credit-time { display: block; margin-top: 2px; color: var(--muted); font-size: 12px; font-weight: 450; }
.deposit-credit-total {
  margin-top: 16px;
  padding: 15px 16px;
  border: 1px solid color-mix(in srgb, var(--accent) 22%, var(--line));
  border-radius: 16px;
  background: linear-gradient(120deg, color-mix(in srgb, var(--accent) 16%, var(--surface)), color-mix(in srgb, var(--accent) 4%, var(--surface)));
  color: var(--muted);
  font-size: 12px;
}
.deposit-credit-amount {
  margin-top: 4px;
  color: var(--accent-text);
  font-size: clamp(24px, 8vw, 34px);
  font-weight: 750;
  line-height: 1.1;
  font-variant-numeric: tabular-nums;
  overflow-wrap: anywhere;
}
.deposit-credit-amount small { color: var(--muted); font-size: 13px; }
.deposit-credit-details { margin-top: 5px; font-size: 13px; }
.deposit-credit-details div { display: flex; justify-content: space-between; align-items: baseline; gap: 12px; padding-block: 10px; }
.deposit-credit-details div + div { border-top: 1px dashed var(--line); }
.deposit-credit-details dt { flex: none; color: var(--muted); }
.deposit-credit-details dd { min-width: 0; text-align: end; overflow-wrap: anywhere; }
.deposit-credit-balance { color: var(--accent-text); font-weight: 700; }
.deposit-credit-actions { display: grid; grid-template-columns: minmax(0, 1fr) minmax(0, 2fr); gap: 10px; margin-top: 9px; }
.deposit-credit-actions .button { min-height: 48px; border-radius: 14px; }
@keyframes deposit-receipt-in { from { transform: translateY(100%); } to { transform: translateY(0); } }
@media (prefers-reduced-motion: reduce) { .sheet.deposit-credit-dialog { animation: none; } }
</style>
