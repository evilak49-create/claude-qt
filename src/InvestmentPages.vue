<script setup>
import { computed, nextTick, onMounted, onUnmounted, ref, watch } from 'vue'
import AppIcon from './AppIcon.vue'
import DialogSheet from './DialogSheet.vue'
import PageTitle from './PageTitle.vue'
import LoadState from './LoadState.vue'
import EmptyState from './EmptyState.vue'
import RecordPager from './RecordPager.vue'
import { investmentQuote, singaporeDate } from './business-rules.js'
import { investments } from './demo-data.js'
import { demo } from './demo-platform.js'
import { api, live, liveInvestment, liveInvestmentRecord, requestIdentity, server, useRemote } from './member-api.js'

const { route, go, l, local, t, money, state, balance, drafts, locale, findInvestment, submitInvestment } = demo
const maxShares = live ? 1000000 : 9999
const quantity = computed(() => {
  const input = String(drafts.invest?.shares)
  const shares = Number(input)
  return /^\d{1,7}$/.test(input) && shares <= maxShares ? shares : 0
})
const quote = computed(() => selected.value && investmentQuote(selected.value, quantity.value))
const status = { earning: ['收益中', 'Earning'], exception: ['异常', 'Exception'], completed: ['已完成', 'Completed'] }
const statusTone = { earning: 'positive', exception: 'danger', completed: 'positive' }
const statusFilter = ref('all')
const dateFilter = ref('today')
const start = ref('')
const end = ref('')
const page = ref(1)
const error = ref('')
const busy = ref(false)
const identity = requestIdentity()
const invalidDate = computed(() => start.value && end.value && end.value < start.value)
const dateReady = computed(() => dateFilter.value !== 'custom' || Boolean(start.value && end.value && !invalidDate.value))
const filteredRecords = computed(() => dateFilter.value === 'custom' || statusFilter.value !== 'all')

function handleEmptyRecords() {
  if (!filteredRecords.value) {
    go('invest')
    return
  }
  statusFilter.value = 'all'
  dateFilter.value = 'today'
  page.value = 1
}

const remote = useRemote(() => {
  if (route.value.name === 'invest') return JSON.stringify({ language: locale.value })
  if (dateFilter.value === 'custom' && (!start.value || !end.value || invalidDate.value)) return null
  return JSON.stringify({
    language: locale.value, status: statusFilter.value === 'all' ? '' : statusFilter.value === 'earning' ? 'active' : statusFilter.value,
    date_from: dateFilter.value === 'custom' ? start.value : '', date_to: dateFilter.value === 'custom' ? end.value : '', page: page.value, per_page: 25,
  })
}, async (value) => {
  const query = JSON.parse(value)
  if (route.value.name === 'invest') {
    const [projects, profile] = await Promise.all([api('investments/projects', { query }), api('me')])
    server.balance = profile.balance_cents
    return projects.map(liveInvestment)
  }
  const { data, meta } = await api('investments/orders', { query, envelope: true })
  if (route.value.id && page.value === 1 && statusFilter.value === 'all' && dateFilter.value === 'today'
      && !data.some((item) => String(item.id) === route.value.id)) {
    const order = await api('investments/orders/' + route.value.id)
    if (singaporeDate(new Date(order.created_at)) === singaporeDate()) data.unshift(order)
  }
  return { records: data.map(liveInvestmentRecord), meta }
})
const projects = computed(() => live ? remote.data.value ?? [] : investments)
const selected = computed(() => drafts.invest && (live ? projects.value.find(({ id }) => drafts.invest.id === id) : findInvestment(drafts.invest.id)))
const results = computed(() => {
  if (live) return remote.data.value?.records ?? []
  if (dateFilter.value === 'custom' && (!start.value || !end.value || invalidDate.value)) return []
  return state.investmentRecords.filter((record) => {
    if (statusFilter.value !== 'all' && record.status !== statusFilter.value) return false
    const date = singaporeDate(new Date(record.time))
    return dateFilter.value === 'today' ? date === singaporeDate() : date >= start.value && date <= end.value
  })
})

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
  go('investment-records', record.id)
}

async function focusRecord() {
  if (route.value.name === 'investment-records' && route.value.id) {
    await nextTick()
    document.getElementById(route.value.id)?.scrollIntoView({ block: 'nearest' })
  }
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
  <section class="page-stack" :class="{ 'investment-page': route.name === 'invest' }">
    <template v-if="route.name === 'invest'">
      <PageTitle :title="t('invest')" root><button class="text-button" type="button" @click="go('investment-records')">{{ l('投资记录', 'Investment records') }}</button></PageTitle>

      <div class="investment-balance">
        <dl>
          <dt>{{ t('balance') }}</dt>
          <dd>{{ live && !remote.data.value ? '—' : money(balance) }} <small>USD</small></dd>
        </dl>
        <span class="investment-balance-icon" aria-hidden="true"><AppIcon name="wallet" /></span>
      </div>

      <section class="investment-offers" aria-labelledby="investment-offers-heading">
        <h2 id="investment-offers-heading">{{ l('投资项目', 'Investment plans') }}</h2>
        <LoadState v-if="live" :busy="remote.busy.value && !remote.data.value" :error="remote.error.value" @retry="remote.reload" />
        <EmptyState v-if="live && remote.data.value && !projects.length && !remote.busy.value && !remote.error.value"
          :message="l('暂无投资项目', 'No investment projects')" :action-label="t('support')" @action="go('support')" />
        <div v-if="projects.length" class="investment-grid">
          <article v-for="project in projects" :key="project.id" class="investment-card" :data-open="project.open">
            <header class="investment-card-header">
              <span class="investment-project-icon" :class="project.tone">
                <img v-if="project.iconUrl" class="app-icon" :src="project.iconUrl" alt="" />
                <AppIcon v-else :name="project.icon" />
              </span>
              <h3>{{ local(project.name) }}</h3>
            </header>

            <dl class="investment-payouts">
              <div>
                <dt>{{ l('每份每日到账', 'Daily payout per unit') }}</dt>
                <dd>{{ money(project.daily) }}</dd>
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
                {{ project.open ? t('invest') : l('暂未开放', 'Not open yet') }}
              </button>
            </footer>
          </article>
        </div>
      </section>

      <DialogSheet v-if="selected" class="investment-order" :title="local(selected.name)" @close="close">
        <div class="investment-order-controls">
          <label for="shares">{{ l('份数', 'Units') }}</label>
          <div class="quantity">
            <button type="button" :disabled="quantity <= 1" :aria-label="l('减少份数', 'Decrease units')" @click="drafts.invest.shares = String(quantity - 1)">−</button>
            <input id="shares" v-model="drafts.invest.shares" inputmode="numeric" :maxlength="String(maxShares).length" />
            <button type="button" :disabled="quantity >= maxShares" :aria-label="l('增加份数', 'Increase units')" @click="drafts.invest.shares = String(quantity + 1)">+</button>
          </div>
        </div>

        <dl class="stats-list investment-order-quote">
          <div class="investment-order-cost"><dt>{{ l('本次投入', 'Total cost') }}</dt><dd>{{ money(quote.cost) }}</dd></div>
          <div><dt>{{ l('每日到账', 'Daily payout') }}</dt><dd>{{ money(quote.daily) }}</dd></div>
          <div><dt>{{ l('周期总到账（含本金）', 'Total payout incl. principal') }}</dt><dd>{{ money(quote.total) }}</dd></div>
          <div><dt>{{ t('balance') }}</dt><dd>{{ money(balance) }}</dd></div>
        </dl>
        <p v-if="error" class="inline-message danger" role="alert">{{ error }}</p>
        <button v-if="selected.open && quote.cost > balance" class="button button-primary full" type="button" :disabled="busy" @click="go('deposit')">
          {{ l('余额不足 · 去充值', 'Insufficient balance · Deposit') }}
        </button>
        <button v-else class="button button-primary full" type="button" :disabled="!selected.open || !quantity || busy" @click="confirm">
          {{ busy ? l('提交中…', 'Submitting…') : selected.open ? l('确认投资', 'Confirm investment') : l('暂未开放', 'Not open yet') }}
        </button>
      </DialogSheet>
    </template>
    <template v-else>
      <PageTitle :title="l('投资记录', 'Investment records')" fallback="invest" />
      <section class="detail-form form-stack">
        <div class="filters">
          <label>{{ l('状态', 'Status') }}<select v-model="statusFilter" @change="page = 1"><option value="all">{{ l('全部', 'All') }}</option><option v-for="(item, key) in status" :key="key" :value="key">{{ local(item) }}</option></select></label>
          <label>{{ l('时间', 'Date') }}<select v-model="dateFilter" @change="page = 1"><option value="today">{{ l('今天', 'Today') }}</option><option value="custom">{{ l('自选日期', 'Custom range') }}</option></select></label>
        </div>
        <div v-if="dateFilter === 'custom'" class="filters">
          <label>{{ l('开始日期', 'Start date') }}<input v-model="start" type="date" @change="page = 1" /></label>
          <label>{{ l('结束日期', 'End date') }}<input v-model="end" type="date" @change="page = 1" /></label>
        </div>
        <p v-if="invalidDate && dateFilter === 'custom'" class="inline-message danger">{{ l('结束日期不能早于开始日期', 'End date must be on or after start date') }}</p>
      </section>
      <LoadState v-if="live" :busy="remote.busy.value && !remote.data.value" :error="remote.error.value" @retry="remote.reload" />
      <EmptyState v-if="dateReady && !results.length && (!live || (remote.data.value && !remote.busy.value && !remote.error.value))"
        :message="filteredRecords ? l('所选范围暂无投资记录', 'No records in the selected range') : l('今天暂无投资记录', 'No investments today')"
        :action-label="filteredRecords ? l('清除筛选', 'Clear filters') : l('查看投资项目', 'Browse investment projects')" @action="handleEmptyRecords" />
      <article v-for="record in results" :id="record.id" :key="record.id" class="detail-record record-card" :class="{ focused: record.id === route.id }">
        <div class="row-between"><h2>{{ local(record.name ?? findInvestment(record.project).name) }}</h2><span class="tag" :data-tone="statusTone[record.status]">{{ local(status[record.status]) }}</span></div>
        <p v-if="record.reason" class="small danger record-subline">{{ local(record.reason) }}</p>
        <dl class="detail-stat-grid">
          <div><dt>{{ l('投资份数', 'Units') }}</dt><dd>{{ record.shares }}</dd></div>
          <div><dt>{{ l('周期进度', 'Progress') }}</dt><dd>{{ record.elapsed }}/{{ record.days }} {{ t('unit') }}</dd></div>
          <div><dt>{{ l('已到账金额', 'Received') }}</dt><dd class="positive">{{ money(record.received) }}</dd></div>
        </dl>
        <progress class="progress" :value="record.elapsed" :max="record.days" :aria-label="l('周期进度', 'Progress')" />
      </article>
      <RecordPager v-if="live && remote.data.value?.meta" :page="page" :total-pages="remote.data.value.meta.last_page" :busy="remote.busy.value" @change="page = $event" />
    </template>
  </section>
</template>

<style src="./investment.css"></style>
