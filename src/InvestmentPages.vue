<script setup>
import { computed, nextTick, onMounted, onUnmounted, ref, watch } from 'vue'
import AppIcon from './AppIcon.vue'
import DialogSheet from './DialogSheet.vue'
import PageTitle from './PageTitle.vue'
import LoadState from './LoadState.vue'
import EmptyState from './EmptyState.vue'
import RecordPager from './RecordPager.vue'
import DateRangeSheet from './LedgerRangeSheet.vue'
import { investmentQuote, singaporeDate } from './business-rules.js'
import { investments } from './demo-data.js'
import { demo } from './demo-platform.js'
import { api, live, liveInvestment, liveInvestmentRecord, requestIdentity, server, useRemote } from './member-api.js'
import './ledger.css'
import './rental-records.css'

const { route, go, l, local, t, money, dateTime, state, balance, drafts, locale, findInvestment, submitInvestment } = demo
const maxShares = live ? 1000000 : 9999
const quantity = computed(() => {
  const input = String(drafts.invest?.shares)
  const shares = Number(input)
  return /^\d{1,7}$/.test(input) && shares <= maxShares ? shares : 0
})
const quote = computed(() => drafts.invest && investmentQuote(drafts.invest.snapshot, quantity.value))
const shortfall = computed(() => Math.max(0, (quote.value?.cost ?? 0) - balance.value))
const offerStyles = [
  { tone: 'blue', icon: 'shield' },
  { tone: 'rose', icon: 'gem' },
  { tone: 'amber', icon: 'trophy' },
]
const offerStyle = (index) => offerStyles[Math.max(0, index) % offerStyles.length]
const status = { earning: ['收益中', 'Earning'], exception: ['异常', 'Exception'], completed: ['已完成', 'Completed'] }
const statusFilter = ref('all')
const defaultRecordRange = { key: 'all', from: '', to: '' }
const recordRange = ref(defaultRecordRange)
const rangeOpen = ref(false)
const page = ref(1)
const error = ref('')
const busy = ref(false)
const identity = requestIdentity()
const filteredRecords = computed(() => recordRange.value.key !== 'all' || statusFilter.value !== 'all')

function handleEmptyRecords() {
  if (!filteredRecords.value) {
    go('invest')
    return
  }
  statusFilter.value = 'all'
  applyRange(defaultRecordRange)
}

function changeRecordPage(value) {
  page.value = value
  window.scrollTo(0, 0)
}

function applyRange(range) {
  recordRange.value = range
  rangeOpen.value = false
  changeRecordPage(1)
}

const queryKey = () => {
  if (route.value.name === 'invest') return JSON.stringify({ language: locale.value })
  return JSON.stringify({
    language: locale.value, status: statusFilter.value === 'all' ? '' : statusFilter.value === 'earning' ? 'active' : statusFilter.value,
    date_from: recordRange.value.from, date_to: recordRange.value.to, all_dates: recordRange.value.key === 'all' ? '1' : '',
    page: page.value, per_page: 25,
  })
}
const remote = useRemote(queryKey, async (value) => {
  const query = JSON.parse(value)
  if (route.value.name === 'invest') {
    const [projects, profile] = await Promise.all([api('investments/projects', { query }), api('me')])
    server.balance = profile.balance_cents
    return projects.map(liveInvestment)
  }
  const { data, meta } = await api('investments/orders', { query, envelope: true })
  const focus = route.value.id
  if (focus && query.page === 1 && !query.status && !data.some((item) => String(item.id) === focus)) {
    const order = await api('investments/orders/' + focus, { query: { language: query.language } })
    const day = singaporeDate(new Date(order.created_at))
    if (query.all_dates || (day >= query.date_from && day <= query.date_to)) data.unshift(order)
  }
  return { records: data.map(liveInvestmentRecord), meta, key: value }
})
const projects = computed(() => live ? remote.data.value ?? [] : investments)
const selected = computed(() => drafts.invest && (live ? projects.value.find(({ id }) => drafts.invest.id === id) : findInvestment(drafts.invest.id)))
const selectedStyle = computed(() => offerStyle(projects.value.findIndex(({ id }) => id === selected.value?.id)))
const recordResponse = computed(() => remote.data.value?.key === queryKey() ? remote.data.value : null)
const localScopedOrders = computed(() => {
  const { key, from, to } = recordRange.value
  if (key === 'all') return state.investmentRecords
  return state.investmentRecords.filter((record) => {
    const date = singaporeDate(new Date(record.time))
    return date >= from && date <= to
  })
})
const results = computed(() => live ? recordResponse.value?.records ?? [] : localScopedOrders.value
  .filter((record) => statusFilter.value === 'all' || record.status === statusFilter.value))
const summary = computed(() => {
  if (live) {
    const meta = recordResponse.value?.meta
    if (!meta?.status_counts) return null
    const { active, exception, completed } = meta.status_counts
    return { counts: { all: active + exception + completed, earning: active, exception, completed }, received: meta.received_cents }
  }
  const totals = { counts: { all: localScopedOrders.value.length, earning: 0, exception: 0, completed: 0 }, received: 0 }
  for (const record of localScopedOrders.value) {
    totals.counts[record.status] += 1
    totals.received += record.received
  }
  return totals
})
const filters = computed(() => [
  ['all', ['全部', 'All']], ['earning', status.earning], ['completed', status.completed],
  ...((summary.value?.counts.exception || statusFilter.value === 'exception') ? [['exception', status.exception]] : []),
])
const rangeLabel = computed(() => {
  const { key, from, to } = recordRange.value
  const labels = { all: l('全部时间', 'All time'), today: l('今天', 'Today'), yesterday: l('昨天', 'Yesterday'), 7: l('近 7 天', 'Last 7 days'), 30: l('近 30 天', 'Last 30 days'), month: l('本月', 'This month') }
  return key === 'custom' ? [...new Set([from.slice(5), to.slice(5)])].join('–') : labels[key]
})
const endFormat = computed(() => new Intl.DateTimeFormat(locale.value, { timeZone: 'Asia/Singapore', month: 'short', day: 'numeric' }))
function orderEnd(record) {
  if (record.endAt) return record.endAt
  if (!live && record.status !== 'exception') return Date.parse(singaporeDate(new Date(record.time)) + 'T12:00:00+08:00') + record.days * 86_400_000
  return null
}

function buy(project) {
  identity.reset()
  error.value = ''
  drafts.invest = { id: project.id, shares: '1', snapshot: { ...project } }
}

function close() {
  error.value = ''
  drafts.invest = null
}

async function confirm() {
  if (busy.value || !selected.value?.open || !quantity.value || quote.value.cost > balance.value) return
  if (live) {
    busy.value = true
    error.value = ''
    const snapshot = drafts.invest.snapshot
    const body = { project_id: Number(selected.value.id), price_cents: snapshot.price, daily_cents: snapshot.daily, days: snapshot.days, shares: quantity.value }
    try {
      const record = await api('investments/orders', { method: 'POST', body, requestId: identity.get(body) })
      server.balance = record.balance_cents
      demo.notify(l('投资成功', 'Investment successful'))
      close()
      identity.reset()
      go('investment-records', String(record.id))
    } catch (failure) {
      error.value = failure.message
      if (failure.status === 409) {
        const selectedId = selected.value.id
        await remote.reload()
        const next = projects.value.find(({ id }) => id === selectedId)
        if (next && drafts.invest) drafts.invest.snapshot = { ...next }
        identity.reset()
      }
    } finally { busy.value = false }
    return
  }
  const record = submitInvestment(selected.value, quantity.value, drafts.invest.snapshot)
  if (record.error) {
    error.value = record.error
    drafts.invest.snapshot = { ...selected.value }
    return
  }
  close()
  demo.notify(l('投资成功', 'Investment successful'))
  go('investment-records', record.id)
}

let focusedOrder = false
async function focusRecord() {
  if (focusedOrder || route.value.name !== 'investment-records' || !route.value.id) return
  await nextTick()
  const node = document.getElementById(route.value.id)
  if (focusedOrder || !node) return
  focusedOrder = true
  node.scrollIntoView({ block: 'nearest' })
}
let poll
onMounted(() => {
  focusRecord()
  if (live && locale.value !== 'zh-CN') poll = setInterval(() => { if (!busy.value) remote.reload() }, 12000)
})
onUnmounted(() => clearInterval(poll))
watch(remote.data, focusRecord)
</script>

<template>
  <section class="page-stack" :class="{ 'investment-page': route.name === 'invest', 'investment-records-page': route.name === 'investment-records' }">
    <template v-if="route.name === 'invest'">
      <PageTitle :title="t('invest')" root>
        <button class="text-button page-title-action-link investment-records-link" type="button" @click="go('investment-records')">
          <AppIcon name="book" /><span>{{ l('投资记录', 'Investment records') }}</span>
        </button>
      </PageTitle>

      <section class="investment-offers" :aria-label="l('投资项目', 'Investment plans')">
        <LoadState v-if="live" :busy="remote.busy.value && !remote.data.value" :error="remote.error.value" @retry="remote.reload" />
        <EmptyState v-if="live && remote.data.value && !projects.length && !remote.busy.value && !remote.error.value"
          :message="l('暂无投资项目', 'No investment projects')" :action-label="t('support')" @action="go('support')" />
        <div v-if="projects.length" class="investment-grid">
          <article v-for="(project, index) in projects" :key="project.id" class="investment-card" :class="offerStyle(index).tone" :data-open="project.open">
            <header class="investment-card-header">
              <span class="investment-project-icon">
                <img v-if="project.iconUrl" class="app-icon" :src="project.iconUrl" alt="" />
                <AppIcon v-else :name="offerStyle(index).icon" />
              </span>
              <h3>{{ local(project.name) }}</h3>
            </header>

            <dl class="investment-payouts">
              <div>
                <dt>{{ l('每份每日到账', 'Daily payout per unit') }}</dt>
                <dd>{{ money(project.daily) }} <small>{{ l('/天', '/ day') }}</small></dd>
              </div>
              <div>
                <dt>{{ l('周期总到账（含本金）', 'Total payout per unit, incl. principal') }}</dt>
                <dd>{{ money(project.daily * project.days) }}</dd>
              </div>
            </dl>

            <footer class="investment-card-footer">
              <dl class="investment-terms">
                <div><dt>{{ l('每份投入', 'Cost per unit') }}</dt><dd>{{ money(project.price) }}</dd></div>
                <div><dt>{{ t('days') }}</dt><dd>{{ project.days }} {{ t('unit') }}</dd></div>
              </dl>
              <button class="button button-primary" type="button" :disabled="!project.open" @click="buy(project)">
                {{ project.open ? t('invest') : l('暂未开放', 'Not open yet') }} <AppIcon v-if="project.open" name="chevron" />
              </button>
            </footer>
          </article>
        </div>
      </section>

      <DialogSheet v-if="selected" class="investment-order" :class="selectedStyle.tone" :title="local(selected.name)" :dismissible="!busy" @close="close">
        <template #heading>
          <span class="investment-project-icon">
            <img v-if="selected.iconUrl" class="app-icon" :src="selected.iconUrl" alt="" />
            <AppIcon v-else :name="selectedStyle.icon" />
          </span>
          {{ local(selected.name) }}
        </template>
        <div class="investment-order-controls">
          <label for="shares">{{ l('投资份数', 'Units') }} <small>{{ l('每份', 'Per unit') }} {{ money(drafts.invest.snapshot.price) }}</small></label>
          <div class="quantity">
            <button type="button" :disabled="busy || quantity <= 1" :aria-label="l('减少份数', 'Decrease units')" @click="drafts.invest.shares = String(quantity - 1)">−</button>
            <input id="shares" v-model="drafts.invest.shares" inputmode="numeric" :maxlength="String(maxShares).length" :disabled="busy" />
            <button type="button" :disabled="busy || quantity >= maxShares" :aria-label="l('增加份数', 'Increase units')" @click="drafts.invest.shares = String(quantity + 1)">+</button>
          </div>
        </div>

        <dl class="stats-list investment-order-quote">
          <div class="investment-order-daily"><dt>{{ l('每日到账', 'Daily payout') }}</dt><dd>{{ money(quote.daily) }}</dd></div>
          <div><dt>{{ l('周期总到账（含本金）', 'Total payout incl. principal') }}</dt><dd>{{ money(quote.total) }}</dd></div>
          <div class="investment-order-cost"><dt>{{ l('需支付', 'Amount to pay') }}</dt><dd>{{ money(quote.cost) }}</dd></div>
        </dl>
        <div class="investment-order-balance">
          <span>{{ t('balance') }} {{ money(balance) }}</span>
          <span v-if="shortfall" class="danger">{{ l('余额不足，还差', 'Insufficient balance. Short by') }} {{ money(shortfall) }}</span>
          <span v-else>{{ l('投资后', 'After investment') }} {{ money(balance - quote.cost) }}</span>
        </div>
        <p v-if="error" class="inline-message danger" role="alert">{{ error }}</p>
        <button class="button button-primary full investment-confirm" type="button" :disabled="!selected.open || !quantity || !!shortfall || busy" @click="confirm">
          {{ busy ? l('提交中…', 'Submitting…') : selected.open ? l('确认投资', 'Confirm investment') : l('暂未开放', 'Not open yet') }}
        </button>
        <button v-if="selected.open && shortfall" class="text-button investment-order-deposit" type="button" :disabled="busy" @click="go('deposit')">{{ l('去充值', 'Go to deposit') }}</button>
      </DialogSheet>
    </template>
    <template v-else>
      <div class="rental-records-head">
        <PageTitle :title="l('投资记录', 'Investment records')" fallback="invest">
          <button type="button" class="ledger-range-trigger" :class="{ 'is-active': recordRange.key !== 'all' }"
            :aria-label="l('时间筛选', 'Filter by date') + ' · ' + rangeLabel"
            aria-haspopup="dialog" @click="rangeOpen = true">
            <span v-if="recordRange.key !== 'all'" class="ledger-range-label">{{ rangeLabel }}</span>
            <span class="ledger-calendar-icon" aria-hidden="true"></span>
          </button>
        </PageTitle>
        <div class="ledger-filter investment-record-filter" :class="{ 'has-exceptions': filters.length === 4 }"
          role="group" :aria-label="l('按状态筛选', 'Filter by status')">
          <button v-for="[key, label] in filters" :key="key" :data-status="key" type="button"
            :aria-pressed="statusFilter === key" @click="statusFilter = key; changeRecordPage(1)">
            {{ local(label) }}<span v-if="summary">{{ summary.counts[key] ?? 0 }}</span>
          </button>
        </div>
      </div>
      <DateRangeSheet v-if="rangeOpen" :range="recordRange" :custom-label="l('自定义日期（按投资时间）', 'Custom investment dates')"
        @close="rangeOpen = false" @apply="applyRange" />
      <dl v-if="summary" class="ledger-summary investment-record-summary">
        <div><dt>{{ l('收益中的计划', 'Plans earning') }}</dt><dd>{{ summary.counts.earning }} <small>{{ l('个', 'plans') }}</small></dd></div>
        <div><dt>{{ l('累计已到账', 'Total received') }}</dt><dd>{{ money(summary.received) }} <small>USD</small></dd></div>
      </dl>
      <LoadState v-if="live" :busy="remote.busy.value && !recordResponse" :error="remote.error.value" @retry="remote.reload" />
      <EmptyState v-if="!results.length && (!live || (recordResponse && !remote.busy.value && !remote.error.value))"
        :message="filteredRecords ? l('所选范围暂无投资记录', 'No records in the selected range') : l('暂无投资记录', 'No investment records yet')"
        :action-label="filteredRecords ? l('清除筛选', 'Clear filters') : l('查看投资项目', 'Browse investment projects')" @action="handleEmptyRecords" />
      <article v-for="record in results" :id="record.id" :key="record.id" class="rental-record-card" :class="{ 'is-focused': record.id === route.id }">
        <header class="rental-record-card-head">
          <span class="rental-record-icon investment-record-icon">
            <img v-if="record.iconUrl" :src="record.iconUrl" alt="" />
            <AppIcon v-else name="trend" />
          </span>
          <div>
            <h2>{{ local(record.name ?? findInvestment(record.project)?.name ?? ['投资计划', 'Investment plan']) }}</h2>
            <p>{{ l('投资于', 'Invested') }} <time>{{ dateTime(record.time) }}</time></p>
          </div>
          <span class="rental-record-status" :data-status="{ earning: 'active', completed: 'ended', exception: 'rejected' }[record.status]">{{ local(status[record.status] ?? [record.status, record.status]) }}</span>
        </header>
        <dl class="rental-record-stats">
          <div><dt>{{ l('投资份数', 'Units') }}</dt><dd>{{ record.shares }} <small>{{ l('份', 'units') }}</small></dd></div>
          <div><dt>{{ l('周期进度', 'Progress') }}</dt><dd>{{ record.elapsed }}<small> / {{ record.days }} {{ t('unit') }}</small></dd></div>
          <div><dt>{{ l('已到账金额', 'Amount received') }}</dt><dd :class="{ 'is-earned': record.received > 0 }">{{ money(record.received) }}</dd></div>
        </dl>
        <div class="rental-record-progress" :class="{ 'is-ended': record.status !== 'earning' }">
          <progress :value="record.elapsed" :max="record.days" :aria-label="l('周期进度', 'Progress')"></progress>
          <div>
            <span v-if="record.status === 'earning' && !record.elapsed">{{ l('等待首次发放', 'Awaiting first payout') }}</span>
            <span v-else>{{ l('已发放', 'Paid') }} <strong>{{ record.elapsed }} / {{ record.days }}</strong> {{ t('unit') }}</span>
            <span v-if="orderEnd(record)">{{ endFormat.format(orderEnd(record)) }} {{ record.status === 'completed' ? l('已结束', 'ended') : l('预计结束', 'expected end') }}</span>
          </div>
        </div>
        <p v-if="record.reason" class="rental-record-reason"><AppIcon name="info" /><span>{{ local(record.reason) }}</span></p>
      </article>
      <RecordPager v-if="live && recordResponse?.meta" :page="page" :total-pages="recordResponse.meta.last_page" :busy="remote.busy.value" @change="changeRecordPage" />
      <p v-if="results.length && (!live || page >= recordResponse?.meta?.last_page)" class="rental-record-end">{{ l('没有更多了', 'No more records') }}</p>
    </template>
  </section>
</template>

<style src="./investment.css"></style>
