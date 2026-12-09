<script setup>
import { computed, nextTick, onMounted, onUnmounted, ref, watch } from 'vue'
import AppIcon from './AppIcon.vue'
import FormErrorCard from './FormErrorCard.vue'
import GoogleAppPasswordGuide from './GoogleAppPasswordGuide.vue'
import OrderNumber from './OrderNumber.vue'
import OrderNumberSearch from './OrderNumberSearch.vue'
import DialogSheet from './DialogSheet.vue'
import PageTitle from './PageTitle.vue'
import LoadState from './LoadState.vue'
import EmptyState from './EmptyState.vue'
import RecordPager from './RecordPager.vue'
import DateRangeSheet from './LedgerRangeSheet.vue'
import { rentalFields, terms } from './demo-data.js'
import { demo } from './demo-platform.js'
import { singaporeDate } from './business-rules.js'
import { api, live, liveRental, liveRentalRecord, requestIdentity, useRemote } from './member-api.js'
import './ledger.css'
import './rental-records.css'
import './rental-application.css'

const { route, go, back, l, local, t, dollars, money, dateTime, state, drafts, locale, clock, findRental, submitRental, rentShop, notify } = demo
const hosted = computed(() => route.value.name === 'shop-rent')
const application = computed(() => hosted.value || route.value.name === 'rent')
const recordId = computed(() => route.value.id === 'active' ? '' : route.value.id)
const page = ref(1)
const orderNumber = ref('')
const recordFilter = ref(route.value.id === 'active' ? 'active' : '')
const recordRange = ref({ key: 'all', from: '', to: '' })
const rangeOpen = ref(false)
const recordsKey = () => [locale.value, page.value, recordFilter.value, recordRange.value.from, recordRange.value.to, orderNumber.value].join(':')
const hasGuideArticle = computed(() => live && route.value.name === 'registration-guide' && Boolean(route.value.id))
const remote = useRemote(() => route.value.name === 'registration-guide' && !hasGuideArticle.value ? null : recordsKey(), async (queryKey) => {
  const query = { language: locale.value }
  if (hosted.value) return api('shop/items/' + encodeURIComponent(route.value.id), { query })
  if (route.value.name === 'rent') return liveRental(await api('rentals/projects/' + route.value.id, { query }))
  if (route.value.name === 'registration-guide') return api('help/articles/' + encodeURIComponent(route.value.id), { query })
  if (route.value.name === 'terms') return (await api('content', { query })).rental.terms
  const requestedPage = page.value
  const status = recordFilter.value
  const focus = recordId.value
  const { from, to } = recordRange.value
  const { data, meta } = await api('rentals/applications', { envelope: true, query: {
    ...query, status: status === 'ended' ? 'expired' : status, date_from: from, date_to: to, order_no: orderNumber.value, page: requestedPage, per_page: 25,
  } })
  if (requestedPage === 1 && focus && !status && !from && !to && !orderNumber.value && !data.some((entry) => String(entry.id) === focus)) {
    data.unshift(await api('rentals/applications/' + focus, { query }))
  }
  return { records: data.map(liveRentalRecord), meta, queryKey }
}, { pageCopy: true })
const hostedItem = computed(() => live ? remote.data.value : state.shopItems.find(({ id }) => id === route.value.id))
const demoFields = (id) => (rentalFields[id] ?? []).map(([key, zh, en, required]) => ({ key, label: l(zh, en), required, type: key === 'note' ? 'textarea' : 'text' }))
const project = computed(() => {
  if (!hosted.value) return live ? remote.data.value : findRental(route.value.id)
  const item = hostedItem.value
  if (item?.status !== 'owned' || item.can_rent === false || Date.parse(item.action_deadline) <= clock.value) return null
  return liveRental({ ...item, name: { text: item.name }, cost_cents: item.unit_price_cents,
    is_open: true, application_fields: live ? item.fields : demoFields(item.project_id) })
})
const fields = computed(() => live || hosted.value ? project.value.fields : demoFields(project.value.id))
const recordResponse = computed(() => remote.data.value?.queryKey === recordsKey() ? remote.data.value : null)
const localRangeRecords = computed(() => {
  const { from, to } = recordRange.value
  return state.rentalRecords.filter((record) => {
    if (orderNumber.value && record.order_no !== orderNumber.value) return false
    if (!from && !to) return true
    const day = singaporeDate(new Date(record.time))
    return day >= from && day <= to
  })
})
const records = computed(() => live ? recordResponse.value?.records ?? [] : localRangeRecords.value
  .filter((record) => !recordFilter.value || record.status === recordFilter.value))
const status = { pending: ['审核中', 'In review'], active: ['出租中', 'Active'], paused: ['暂停中', 'Paused'], ended: ['已到期', 'Expired'], rejected: ['审核未通过', 'Rejected'], cancelled: ['已取消', 'Cancelled'] }
const filters = [
  ['', '全部', 'All'], ['active', '出租中', 'Active'], ['paused', ...status.paused], ['pending', '审核中', 'In review'],
  ['ended', '已到期', 'Expired'], ['rejected', '未通过', 'Rejected'],
]
const settledDays = (record) => Math.min(record.days, Math.max(0, record.elapsed ?? (record.status === 'ended' ? record.days : 0)))
const progressDays = (record) => Math.min(record.days, Math.max(0, record.processed ?? settledDays(record)))
const hasPayoutProgress = (record) => ['active', 'paused', 'ended', 'cancelled'].includes(record.status)
const received = (record) => record.received ?? settledDays(record) * Math.round(record.daily * 100)
const summary = computed(() => {
  if (live) {
    const meta = recordResponse.value?.meta
    if (!meta?.status_counts) return null
    const { expired, ...counts } = meta.status_counts
    return { counts: { ...counts, ended: expired, '': Object.values(meta.status_counts).reduce((sum, count) => sum + count, 0) },
      active_daily_cents: meta.active_daily_cents, received_cents: meta.received_cents }
  }
  const totals = { counts: { '': localRangeRecords.value.length }, active_daily_cents: 0, received_cents: 0 }
  for (const record of localRangeRecords.value) {
    totals.counts[record.status] = (totals.counts[record.status] ?? 0) + 1
    if (record.status === 'active') totals.active_daily_cents += Math.round(record.daily * 100)
    if (hasPayoutProgress(record)) totals.received_cents += received(record)
  }
  return totals
})
const rangeLabel = computed(() => {
  const { key, from, to } = recordRange.value
  const labels = { all: '', today: l('今天', 'Today'), yesterday: l('昨天', 'Yesterday'), 7: l('近 7 天', 'Last 7 days'), 30: l('近 30 天', 'Last 30 days'), month: l('本月', 'This month') }
  return key === 'custom' ? [...new Set([from.slice(5), to.slice(5)])].join('–') : labels[key]
})
const expiryFormat = computed(() => new Intl.DateTimeFormat(locale.value, { timeZone: 'Asia/Singapore', month: 'short', day: 'numeric' }))
function expiry(record) {
  if (record.expiresAt) return record.expiresAt
  if (!live && record.approvedAt) return Date.parse(singaporeDate(new Date(record.approvedAt)) + 'T12:00:00+08:00') + record.days * 86_400_000
  return null
}

function changePage(value) {
  page.value = value
  window.scrollTo(0, 0)
}

function applyRange(range) {
  recordRange.value = range
  rangeOpen.value = false
  changePage(1)
}

function resetRecords() {
  searchRecords('')
}

function searchRecords(number) {
  orderNumber.value = number
  recordFilter.value = ''
  applyRange({ key: 'all', from: '', to: '' })
}
const snapshot = () => ({ daily: project.value.daily, days: project.value.days, terms: project.value.terms?.version ?? 0 })
const draftKey = computed(() => hosted.value ? 'hosted/' + route.value.id : project.value.id)
const draft = computed(() => {
  const key = draftKey.value
  drafts.rental[key] ??= { values: {}, agreed: true, quote: snapshot() }
  return drafts.rental[key]
})
const result = ref(null)
const error = ref('')
const busy = ref(false)
const costInfoOpen = ref(false)
const feeNotice = computed(() => l('提交出租申请时，{policy}。', 'When you submit a rental application, {policy}.').split('{policy}'))
const tutorialId = computed(() => encodeURIComponent(project.value?.tutorialSlug || ''))
const identity = requestIdentity()
const mailboxConfigured = computed(() => !hosted.value && Boolean(project.value?.mailboxApplication))
const mailboxField = computed(() => {
  if (!live || hosted.value || !project.value) return ''
  if (mailboxConfigured.value) return 'email'
  return fields.value.find(({ type }) => type === 'email')?.key
    ?? fields.value.find(({ key, type }) => key === 'account' && type === 'text')?.key ?? ''
})
const mailboxEmail = computed(() => mailboxField.value ? (draft.value.values[mailboxField.value] ?? '').trim().toLowerCase() : '')
const outlookAvailable = computed(() => Boolean(project.value?.outlookAuthorization))
const mailboxDomain = computed(() => /^[^\s@]+@[^\s@]+$/.test(mailboxEmail.value) ? mailboxEmail.value.split('@')[1] : '')
const mailboxProvider = computed(() => {
  const domain = mailboxDomain.value
  if (!domain) return ''
  if (['gmail.com', 'googlemail.com'].includes(domain)) return 'gmail'
  if (['outlook.com', 'hotmail.com', 'live.com', 'msn.com'].includes(domain)) return 'outlook'
  return 'unsupported'
})
const mailboxApplication = computed(() => mailboxConfigured.value || ['gmail', 'outlook'].includes(mailboxProvider.value))
const mailboxEmailError = computed(() => {
  if (!mailboxApplication.value || !mailboxDomain.value) return ''
  if (!outlookAvailable.value && mailboxDomain.value !== 'gmail.com') return l('请使用 @gmail.com 邮箱。', 'Use an @gmail.com email address.')
  if (mailboxProvider.value === 'unsupported') return l('请使用 Gmail 或 Outlook 邮箱。', 'Use a Gmail or Outlook email address.')
  return ''
})
const appPassword = ref('')
const outlookEmail = ref('')
const authorizationBusy = ref(false)
const outlookGranted = computed(() => Boolean(outlookEmail.value && outlookEmail.value === mailboxEmail.value))
const oauthDraftKey = 'rental-outlook-draft'
const mailboxReady = computed(() => !mailboxEmailError.value && (mailboxProvider.value === 'gmail'
  ? /^[a-z0-9]{16}$/i.test(appPassword.value.replaceAll(' ', ''))
  : outlookAvailable.value && mailboxProvider.value === 'outlook' && outlookGranted.value))
const canSubmit = computed(() => Boolean(project.value && (!live || project.value.open) && !busy.value && !result.value
  && draft.value.agreed && (hosted.value || (mailboxApplication.value ? mailboxReady.value : fields.value.every(({ key, required }) => !required || draft.value.values[key]?.trim())))))

watch(mailboxEmail, () => { appPassword.value = '' })

async function authorizeOutlook() {
  authorizationBusy.value = true
  error.value = ''
  try {
    const { url } = await api('rentals/outlook/authorize', {
      method: 'POST', body: { project_id: Number(project.value.id), email: mailboxEmail.value },
    })
    sessionStorage.setItem(oauthDraftKey, JSON.stringify({
      project: project.value.id, email: mailboxEmail.value, agreed: draft.value.agreed, quote: draft.value.quote,
    }))
    window.location.assign(url)
  } catch (failure) {
    error.value = failure.message
    authorizationBusy.value = false
  }
}

watch([mailboxField, () => project.value?.id], async ([field, id]) => {
  if (!field || !id) return
  const url = new URL(location.href)
  const outcome = url.searchParams.get('rental_outlook')
  if (!outcome) return
  url.searchParams.delete('rental_outlook')
  history.replaceState(history.state, '', url)
  try {
    const saved = JSON.parse(sessionStorage.getItem(oauthDraftKey))
    sessionStorage.removeItem(oauthDraftKey)
    if (saved?.project !== id) return
    draft.value.values[field] = saved.email
    draft.value.quote = saved.quote
    draft.value.agreed = saved.agreed
    if (outcome !== 'success') throw new Error()
    const { authorized } = await api('rentals/outlook/status', { query: { project_id: Number(id), email: saved.email } })
    if (!authorized) throw new Error()
    outlookEmail.value = saved.email
  } catch {
    error.value = l('Outlook 授权未完成，请重试。', 'Outlook authorization was not completed. Try again.')
  }
}, { immediate: true })

function fieldHint(field) {
  const hints = {
    account: l('输入游戏账号', 'Enter your game account'),
    region: l('例如：亚服 / 国服一区', 'For example, Asia / Server 1'),
    note: l('账号等级、段位等补充说明', 'Add the account level, rank, or other details'),
  }
  return hints[field.key] ?? ''
}

async function submit() {
  if (!canSubmit.value) return
  error.value = ''
  if (hosted.value) {
    const key = draftKey.value
    const body = { daily_cents: Math.round(draft.value.quote.daily * 100), days: draft.value.quote.days,
      terms_version: draft.value.quote.terms, terms_accepted: true }
    busy.value = true
    try {
      const started = live ? await api('shop/items/' + encodeURIComponent(route.value.id) + '/rent', {
        method: 'POST', query: { language: locale.value }, body, requestId: identity.get(body),
      }) : rentShop(route.value.id)
      delete drafts.rental[key]
      notify(l('已进入出租中', 'Rental started'))
      go('rental-records', String(started.rental_id), true)
    } catch (failure) {
      error.value = failure.message
      if (['project_quote_changed', 'rental_terms_changed', 'shop_item_unavailable'].includes(failure.code)) {
        await remote.reload()
        if (project.value) {
          draft.value.quote = snapshot()
          draft.value.agreed = false
        }
        identity.reset()
      }
    } finally { busy.value = false }
    return
  }
  const values = mailboxApplication.value
    ? { email: mailboxEmail.value, ...(mailboxProvider.value === 'gmail' ? { app_password: appPassword.value } : {}) }
    : Object.fromEntries(fields.value.filter(({ key }) => Object.hasOwn(draft.value.values, key))
      .map(({ key }) => [key, draft.value.values[key]]))
  if (live) {
    busy.value = true
    const body = {
      project_id: Number(project.value.id), daily_cents: Math.round(draft.value.quote.daily * 100), days: draft.value.quote.days,
      terms_version: draft.value.quote.terms, terms_accepted: true, account_data: values,
      ...(mailboxApplication.value ? { mailbox_submission: true } : {}),
    }
    try {
      result.value = liveRentalRecord(await api('rentals/applications', { method: 'POST', body, requestId: identity.get(body) }))
      identity.reset()
      appPassword.value = ''
      delete drafts.rental[project.value.id]
    } catch (failure) {
      error.value = failure.message
      if (failure.code === 'project_quote_changed' || failure.code === 'rental_terms_changed') {
        await remote.reload()
        draft.value.quote = snapshot()
        if (failure.code === 'rental_terms_changed') draft.value.agreed = false
        identity.reset()
      }
    } finally { busy.value = false }
    return
  }
  const record = submitRental(project.value, draft.value.quote, values)
  if (record.error) {
    error.value = record.error
    draft.value.quote = { daily: project.value.daily, days: project.value.days }
    return
  }
  delete drafts.rental[project.value.id]
  result.value = record
}

let poll
let focusedRecord = false
async function focusRecord() {
  if (focusedRecord || route.value.name !== 'rental-records' || !recordId.value) return
  await nextTick()
  const entry = document.getElementById(recordId.value)
  if (focusedRecord || !entry) return
  focusedRecord = true
  entry.scrollIntoView({ block: 'nearest' })
}
watch(remote.data, focusRecord)
onMounted(() => {
  if (live && route.value.name === 'rental-records') {
    poll = setInterval(() => {
      if (route.value.name === 'rental-records' && !document.hidden && !remote.busy.value) remote.reload()
    }, 20000)
  } else if (live && locale.value !== 'zh-CN' && (application.value || route.value.name === 'terms' || hasGuideArticle.value)) {
    poll = setInterval(remote.reload, 12000)
  }
  focusRecord()
})
onUnmounted(() => clearInterval(poll))
</script>

<template>
  <section class="page-stack" :class="{ 'rental-records-page': route.name === 'rental-records', 'rental-application-page': application }">
    <template v-if="application">
      <PageTitle :title="l('出租申请', 'Rental application')" :fallback="hosted ? 'shop-orders' : 'home'" class="rental-application-title">
        <button class="text-button page-title-action-link" type="button" :disabled="busy" @click="go('rental-records')">{{ l('出租记录', 'Rental records') }}</button>
      </PageTitle>
      <LoadState v-if="live" :busy="remote.busy.value && !project" :error="remote.error.value" @retry="remote.reload" />
      <template v-if="project">
        <section class="rental-application-project" aria-labelledby="rental-application-project-name">
          <header class="rental-application-project-head">
            <span v-if="project.iconUrl" class="rental-application-icon" :class="project.tone">
              <img :src="project.iconUrl" alt="" />
            </span>
            <div>
              <h2 id="rental-application-project-name">{{ local(project.name) }}</h2>
              <p>{{ l('固定周期 · 按天结算', 'Fixed term · Daily settlement') }}</p>
            </div>
            <a v-if="!hosted" class="rental-registration-link" :href="tutorialId ? '#/registration-guide/' + tutorialId : '#/registration-guide'"
              @click.exact.prevent="go('registration-guide', tutorialId)">
              {{ l('没有账号？点击查看账号注册教程', 'No account? See the registration guide') }}
            </a>
          </header>
          <dl class="rental-application-earnings"><dt>{{ t('projectTotal') }}</dt><dd>{{ dollars(draft.quote.daily * draft.quote.days) }}</dd></dl>
          <dl class="rental-application-stats">
            <div>
              <dt>
                {{ t('cost') }}
                <button type="button" class="rental-cost-info" :aria-label="l('说明账号成本', 'Explain account cost')" aria-haspopup="dialog" @click="costInfoOpen = true">
                  <span aria-hidden="true">!</span>
                </button>
              </dt>
              <dd>{{ dollars(project.cost) }}</dd>
            </div>
            <div><dt>{{ t('days') }}</dt><dd>{{ draft.quote.days }} {{ t('unit') }}</dd></div>
            <div><dt>{{ t('daily') }}</dt><dd>{{ dollars(draft.quote.daily) }}</dd></div>
          </dl>
        </section>
        <DialogSheet v-if="costInfoOpen" class="rental-cost-dialog" :title="t('cost')" @close="costInfoOpen = false">
          <template #heading>
            <span class="rental-cost-badge" aria-hidden="true"><span>i</span></span>
            <span class="rental-cost-heading">
              {{ t('cost') }}
              <small>{{ hosted ? l('按商城购买价计算', 'Based on the shop purchase price') : l('参考金额，仅用于计算收益率', 'Reference amount, used only to calculate the return rate') }}</small>
            </span>
          </template>
          <template #default="{ close }">
            <ul class="rental-cost-notes">
              <li>
                <span v-if="hosted">{{ l('该账号在商城的购买价为 {price}，已在购买时支付。', 'The shop price for this account was {price}, paid at purchase.', { price: dollars(project.cost) }) }}</span>
                <span v-else>{{ l('准备一个符合要求的游戏账号时，可参考的大致花费。', 'An estimate of what it costs to obtain an eligible game account.') }}</span>
              </li>
              <li>
                <span>{{ feeNotice[0] }}<strong v-if="feeNotice.length > 1">{{ l('平台不会收取这笔费用', 'the platform does not charge this amount') }}</strong>{{ feeNotice[1] }}</span>
              </li>
            </ul>
            <button type="button" class="button button-primary full rental-cost-acknowledge" @click="close">{{ l('我知道了', 'Got it') }}</button>
          </template>
        </DialogSheet>
        <form class="rental-application-form" @submit.prevent="submit" @invalid.capture.prevent="error = $event.target.validationMessage">
          <fieldset :disabled="busy">
            <legend>{{ hosted ? l('托管账号出租', 'Hosted account rental') : l('账号资料', 'Account details') }}</legend>
            <template v-if="hosted">
              <p class="small muted">{{ l('账号信息已隐藏', 'Account details are hidden') }}</p>
              <div v-for="field in fields.length ? fields : [{ key: 'account', label: l('账号资料', 'Account details') }]" :key="field.key" class="rental-application-field">
                <span>{{ field.label }}</span><span class="rental-masked-value" aria-hidden="true">••••••••••••</span>
              </div>
            </template>
            <template v-else>
              <label v-if="mailboxConfigured" class="rental-application-field">
                <span>{{ l('邮箱', 'Email') }}</span>
                <input v-model.trim="draft.values.email" type="email" autocomplete="email" required maxlength="254">
              </label>
              <template v-else>
                <label v-for="field in fields" v-show="!mailboxApplication || field.key === mailboxField" :key="field.key" class="rental-application-field">
                  <span>{{ field.label }} <span v-if="field.required" class="rental-required" aria-hidden="true">*</span><small v-else>{{ l('（选填）', '(optional)') }}</small></span>
                  <textarea v-if="field.type === 'textarea'" v-model="draft.values[field.key]" :placeholder="fieldHint(field)"
                    :required="field.required && !mailboxApplication" maxlength="2000" rows="3" />
                  <input v-else v-model="draft.values[field.key]" :placeholder="fieldHint(field)"
                    :type="['email', 'password'].includes(field.type) ? field.type : 'text'" :inputmode="field.type === 'number' ? 'decimal' : undefined"
                    :required="field.required && (!mailboxApplication || field.key === mailboxField)" maxlength="255" autocomplete="off" />
                </label>
              </template>
              <FormErrorCard v-if="mailboxEmailError" :title="mailboxEmailError" />
              <template v-else-if="mailboxProvider === 'gmail'">
                <label class="rental-application-field">
                  <span>{{ l('应用专用密码', 'App password') }}</span>
                  <input v-model.trim="appPassword" type="password" autocomplete="off" required maxlength="24">
                </label>
                <GoogleAppPasswordGuide />
              </template>
              <template v-else-if="mailboxProvider === 'outlook'">
                <p v-if="outlookGranted" role="status">{{ l('Outlook 已授权', 'Outlook authorized') }}</p>
                <button v-else class="button" type="button" :disabled="authorizationBusy" @click="authorizeOutlook">
                  {{ l('授权 Outlook 邮箱', 'Authorize Outlook') }}
                </button>
              </template>
              <small v-if="mailboxApplication">{{ l('提交后，平台会读取本项目官方发件域名的邮件，用于订阅审核和账号管理。', 'The site reads mail from this project’s official domain to verify subscriptions and manage rentals.') }}</small>
            </template>
            <div class="rental-terms-row">
              <input id="accept-rental-terms" v-model="draft.agreed" type="checkbox" aria-labelledby="rental-terms-consent" required />
              <span id="rental-terms-consent">
                <label for="accept-rental-terms">{{ l('我已阅读并同意', 'I have read and agree to the') }}</label>
                <a href="#/terms" @click.prevent="!busy && go('terms')">{{ l('租赁条款', 'rental terms') }}</a>
              </span>
            </div>
          </fieldset>
          <FormErrorCard v-if="error" :title="error" />
          <button class="button button-primary full" type="submit" :disabled="!canSubmit">
            {{ busy ? l('提交中…', 'Submitting…') : l('确认出租', 'Confirm rental') }}
          </button>
        </form>
      </template>
      <EmptyState v-else-if="!remote.busy.value && !remote.error.value" :message="hosted ? l('该账号当前不可出租', 'This account is unavailable for rental') : l('项目不存在', 'Project not found')"
        :action-label="hosted ? t('shopOrders') : l('查看出租账号', 'Browse rental accounts')" @action="go(hosted ? 'shop-orders' : 'home')" />
      <DialogSheet v-if="result" class="rental-application-result" :title="l('账号已提交，等待审核', 'Account submitted for review')" @close="result = null; back()">
        <template #heading>
          <span class="rental-application-result-icon"><AppIcon name="check" /></span>
          {{ l('账号已提交，等待审核', 'Account submitted for review') }}
        </template>
        <p>{{ l('审核通过后，首笔租金将于次日 12:00（新加坡时间）发放。', 'The first rental payment is scheduled for noon Singapore time on the day after approval.') }}</p>
        <OrderNumber :number="result.order_no" />
        <button class="button button-primary full" type="button" @click="go('rental-records', result.id, true)">{{ l('查看', 'View record') }}</button>
      </DialogSheet>
    </template>
    <template v-else-if="route.name === 'registration-guide'">
      <PageTitle :title="remote.data.value?.title?.text || l('账号注册教程', 'Account registration guide')" />
      <LoadState v-if="hasGuideArticle" :busy="remote.busy.value && !remote.data.value" :error="remote.error.value" @retry="remote.reload" />
      <article v-if="!hasGuideArticle || remote.data.value" class="detail-document registration-guide">
        <div v-if="hasGuideArticle && remote.data.value?.body_html" class="article-rich-body" v-html="remote.data.value.body_html"></div>
        <p v-else-if="hasGuideArticle" class="content-copy">{{ remote.data.value?.body?.text }}</p>
        <ol v-else class="info-list">
          <li>{{ l('打开该游戏的官方客户端或官网，找到账号注册入口。', 'Open the official game client or website and find the account registration page.') }}</li>
          <li>{{ l('按提示完成注册和验证。如申请要求指定区服，请选择对应区服。', 'Follow the registration and verification steps. Choose the required server if the application specifies one.') }}</li>
          <li>{{ l('登录确认账号可用，记下游戏账号或用户 ID，再返回填写出租申请。', 'Sign in to confirm the account works. Note its username or user ID, then return to the rental application.') }}</li>
        </ol>
      </article>
    </template>
    <template v-else-if="route.name === 'terms'">
      <PageTitle :title="l('租赁条款', 'Rental terms')" />
      <LoadState v-if="live" :busy="remote.busy.value && !remote.data.value" :error="remote.error.value" @retry="remote.reload" />
      <article v-if="live ? remote.data.value : true" class="detail-document">
        <div v-if="live && remote.data.value.html" class="article-rich-body" v-html="remote.data.value.html"></div>
        <p v-else-if="live" class="content-copy">{{ remote.data.value.text }}</p>
        <ol v-else class="info-list"><li v-for="line in terms" :key="line[0]">{{ local(line) }}</li></ol>
      </article>
    </template>
    <template v-else>
      <div class="rental-records-head">
        <PageTitle :title="l('出租记录', 'Rental records')" fallback="profile">
          <button type="button" class="ledger-range-trigger" :class="{ 'is-active': rangeLabel }"
            :aria-label="l('时间筛选', 'Filter by date') + (rangeLabel ? ' · ' + rangeLabel : '')"
            aria-haspopup="dialog" @click="rangeOpen = true">
            <span v-if="rangeLabel" class="ledger-range-label">{{ rangeLabel }}</span>
            <span class="ledger-calendar-icon" aria-hidden="true"></span>
          </button>
        </PageTitle>
        <div class="rental-record-tabs" role="group" :aria-label="l('按状态筛选', 'Filter by status')">
          <button v-for="[key, zh, en] in filters" :key="key" :data-status="key" type="button"
            :aria-pressed="recordFilter === key" @click="recordFilter = key; changePage(1)">
            {{ l(zh, en) }}<span v-if="summary">{{ summary.counts[key] ?? 0 }}</span>
          </button>
        </div>
      </div>
      <OrderNumberSearch :model-value="orderNumber" @update:model-value="searchRecords" />
      <DateRangeSheet v-if="rangeOpen" :range="recordRange" :custom-label="l('自定义日期（按提交时间）', 'Custom submission dates')"
        @close="rangeOpen = false" @apply="applyRange" />
      <dl v-if="summary" class="ledger-summary rental-record-summary">
        <div><dt>{{ l('出租中 · 每日收益', 'Active daily earnings') }}</dt><dd>{{ money(summary.active_daily_cents) }} <small>USD</small></dd></div>
        <div><dt>{{ l('累计已获收益', 'Total earnings received') }}</dt><dd>{{ money(summary.received_cents) }} <small>USD</small></dd></div>
      </dl>
      <LoadState v-if="live" :busy="remote.busy.value && !recordResponse" :error="remote.error.value" @retry="remote.reload" />
      <EmptyState v-if="!records.length && (!live || (recordResponse && !remote.busy.value && !remote.error.value))"
        :message="orderNumber ? l('未找到该订单', 'Order not found') : l('暂无出租记录', 'No rental records')"
        :action-label="orderNumber || recordFilter || recordRange.key !== 'all' ? l('查看全部记录', 'View all records') : l('查看出租账号', 'Browse rental accounts')"
        @action="orderNumber || recordFilter || recordRange.key !== 'all' ? resetRecords() : go('home')" />
      <article v-for="record in records" :id="record.id" :key="record.id" class="rental-record-card" :class="{ 'is-focused': record.id === recordId }">
        <header class="rental-record-card-head">
          <span v-if="record.iconUrl" class="rental-record-icon">
            <img :src="record.iconUrl" alt="" />
          </span>
          <div>
            <h2>{{ local(record.name ?? findRental(record.project)?.name ?? ['出租账号', 'Rental account']) }}</h2>
            <p>{{ l('提交于', 'Submitted') }} <time>{{ dateTime(record.time) }}</time></p>
            <OrderNumber class="small muted" :number="record.order_no" />
          </div>
          <span class="rental-record-status" :data-status="record.status">{{ local(status[record.status] ?? [record.status, record.status]) }}</span>
        </header>
        <dl class="rental-record-stats">
          <div><dt>{{ t('daily') }}</dt><dd>{{ dollars(record.daily) }}</dd></div>
          <div><dt>{{ t('days') }}</dt><dd>{{ record.days }} <small>{{ t('unit') }}</small></dd></div>
          <div><dt>{{ l('已获收益', 'Earnings received') }}</dt><dd :class="{ 'is-earned': received(record) > 0 }">{{ hasPayoutProgress(record) ? money(received(record)) : '—' }}</dd></div>
        </dl>
        <div v-if="hasPayoutProgress(record)" class="rental-record-progress" :class="{ 'is-ended': record.status !== 'active' }">
          <progress :value="progressDays(record)" :max="record.days" :aria-label="l('已结算天数', 'Days settled')"></progress>
          <div>
            <span>{{ l('已结算', 'Settled') }} <strong>{{ progressDays(record) }} / {{ record.days }}</strong> {{ t('unit') }}</span>
            <span v-if="record.status !== 'cancelled' && expiry(record)">{{ expiryFormat.format(expiry(record)) }} {{ record.status === 'ended' ? l('已到期', 'expired') : l('预计到期', 'expected expiry') }}</span>
          </div>
        </div>
        <p v-else-if="record.status === 'rejected' && record.reason?.[0]" class="rental-record-reason">
          <AppIcon name="info" /><span><strong>{{ l('未通过原因', 'Rejection reason') }}</strong>{{ local(record.reason) }}</span>
        </p>
        <template v-else-if="record.status === 'pending'">
          <p class="rental-record-wait"><AppIcon name="info" />{{ l('资料审核中，通过后开始计算收益', 'Under review. Earnings start after approval.') }}</p>
          <div v-if="!live" class="action-row">
            <button type="button" class="text-button" @click="demo.reviewRental(record, true)">{{ l('测试审核通过', 'Approve test application') }}</button>
            <button type="button" class="text-button" @click="demo.reviewRental(record, false)">{{ l('测试审核驳回', 'Reject test application') }}</button>
          </div>
        </template>
      </article>
      <RecordPager v-if="live && recordResponse?.meta" :page="page" :total-pages="recordResponse.meta.last_page" :busy="remote.busy.value" @change="changePage" />
      <p v-if="records.length && (!live || page >= recordResponse?.meta?.last_page)" class="rental-record-end">{{ l('没有更多了', 'No more records') }}</p>
    </template>
  </section>
</template>
