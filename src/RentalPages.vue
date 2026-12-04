<script setup>
import { computed, nextTick, onMounted, onUnmounted, ref, watch } from 'vue'
import AppIcon from './AppIcon.vue'
import DialogSheet from './DialogSheet.vue'
import PageTitle from './PageTitle.vue'
import LoadState from './LoadState.vue'
import EmptyState from './EmptyState.vue'
import RecordPager from './RecordPager.vue'
import { rentalFields, terms } from './demo-data.js'
import { demo } from './demo-platform.js'
import { api, live, liveRental, liveRentalRecord, requestIdentity, useRemote } from './member-api.js'

const { route, go, back, l, local, t, dollars, dateTime, state, drafts, locale, findRental, submitRental } = demo
const recordId = computed(() => route.value.id === 'active' ? '' : route.value.id)
const page = ref(1)
const remote = useRemote(() => locale.value + ':' + page.value, async () => {
  const query = { language: locale.value }
  if (route.value.name === 'rent') return liveRental(await api('rentals/projects/' + route.value.id, { query }))
  if (route.value.name === 'terms') return (await api('content', { query })).rental.terms
  const { data, meta } = await api('rentals/applications', { envelope: true, query: { ...query, status: route.value.id === 'active' ? 'active' : '', page: page.value, per_page: 25 } })
  if (page.value === 1 && recordId.value && !data.some((entry) => String(entry.id) === recordId.value)) {
    data.unshift(await api('rentals/applications/' + recordId.value, { query }))
  }
  return { records: data.map(liveRentalRecord), meta }
})
const project = computed(() => live ? remote.data.value : findRental(route.value.id))
const fields = computed(() => live ? project.value.fields : rentalFields[project.value.id].map(([key, zh, en, required]) => ({ key, label: l(zh, en), required, type: 'text' })))
const records = computed(() => {
  if (live) return (remote.data.value?.records ?? []).filter((record) => !recordId.value || record.status !== 'ended' || record.id === recordId.value)
  if (route.value.id === 'active') return demo.activeRentals.value
  if (recordId.value) return state.rentalRecords.filter((record) => record.status !== 'ended' || record.id === recordId.value)
  return state.rentalRecords
})
const status = { pending: ['待审核', 'Pending review'], active: ['出租中', 'Active'], ended: ['已到期', 'Expired'], rejected: ['审核未通过', 'Rejected'] }
const statusTone = { pending: 'pending', active: 'positive', rejected: 'danger' }
const snapshot = () => ({ daily: project.value.daily, days: project.value.days, terms: project.value.terms?.version ?? 0 })
const draft = computed(() => drafts.rental[project.value.id] ??= { values: {}, agreed: false, quote: snapshot() })
const result = ref(null)
const error = ref('')
const busy = ref(false)
const identity = requestIdentity()

async function submit() {
  if (busy.value || !draft.value.agreed || fields.value.some(({ key, required }) => required && !draft.value.values[key]?.trim())) return
  error.value = ''
  if (live) {
    busy.value = true
    const body = {
      project_id: Number(project.value.id), daily_cents: Math.round(draft.value.quote.daily * 100), days: draft.value.quote.days,
      terms_version: draft.value.quote.terms, terms_accepted: true, account_data: draft.value.values,
    }
    try {
      result.value = liveRentalRecord(await api('rentals/applications', { method: 'POST', body, requestId: identity.get(body) }))
      identity.reset()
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
  const record = submitRental(project.value, draft.value.quote, draft.value.values)
  if (record.error) {
    error.value = record.error
    draft.value.quote = { daily: project.value.daily, days: project.value.days }
    return
  }
  delete drafts.rental[project.value.id]
  result.value = record
}

let poll
async function focusRecord() {
  if (route.value.name !== 'rental-records' || !recordId.value) return
  await nextTick()
  document.getElementById(recordId.value)?.scrollIntoView({ block: 'nearest' })
}
watch(remote.data, focusRecord)
onMounted(() => {
  if (live && locale.value !== 'zh-CN' && ['rent', 'terms'].includes(route.value.name)) poll = setInterval(remote.reload, 12000)
  focusRecord()
})
onUnmounted(() => clearInterval(poll))
</script>

<template>
  <section class="page-stack">
    <template v-if="route.name === 'rent'">
      <PageTitle :title="l('出租申请', 'Rental application')" />
      <LoadState v-if="live" :busy="remote.busy.value && !project" :error="remote.error.value" @retry="remote.reload" />
      <form v-if="project" class="page-stack" @submit.prevent="submit">
        <header class="detail-banner">
          <span class="detail-icon"><img v-if="project.iconUrl" class="app-icon" :src="project.iconUrl" alt="" /><AppIcon v-else :name="project.icon" /></span>
          <h2>{{ local(project.name) }}</h2>
        </header>
        <section class="detail-form form-stack">
          <h2>{{ l('账号信息', 'Account details') }}</h2>
          <p v-if="!live" class="small muted">{{ l('请填写本地测试资料。', 'Enter local test details.') }}</p>
          <label v-for="field in fields" :key="field.key">
            {{ field.label }}{{ field.required ? ' *' : '' }}
            <textarea v-if="field.type === 'textarea'" v-model="draft.values[field.key]" :required="field.required" maxlength="2000" rows="3" />
            <input v-else v-model="draft.values[field.key]" :type="['email', 'password'].includes(field.type) ? field.type : 'text'" :inputmode="field.type === 'number' ? 'decimal' : undefined" :required="field.required" maxlength="255" autocomplete="off" />
          </label>
        </section>
        <section class="detail-form form-stack">
          <h2>{{ l('收益概览', 'Earnings overview') }}</h2>
          <dl class="detail-stat-grid detail-rental-quote">
            <div><dt>{{ t('cost') }}</dt><dd>{{ dollars(project.cost) }}</dd></div>
            <div><dt>{{ t('daily') }}</dt><dd>{{ dollars(draft.quote.daily) }}</dd></div>
            <div><dt>{{ t('days') }}</dt><dd>{{ draft.quote.days }} {{ t('unit') }}</dd></div>
            <div><dt>{{ t('projectTotal') }}</dt><dd class="positive">{{ dollars(draft.quote.daily * draft.quote.days) }}</dd></div>
          </dl>
        </section>
        <section class="detail-form form-stack">
          <div class="rental-terms-row">
            <label class="checkbox-row">
              <input v-model="draft.agreed" type="checkbox" required />
              <span>{{ l('我已阅读并同意租赁条款', 'I have read and agree to the rental terms') }}</span>
            </label>
            <button type="button" class="text-button" @click="go('terms')">{{ l('查看《租赁条款》', 'Read the rental terms') }}</button>
          </div>
          <p v-if="error" class="inline-message danger" role="alert">{{ error }}</p>
          <button class="button button-primary full" type="submit" :disabled="!draft.agreed || !!result || busy || (live && !project.open)">{{ l('确认出租', 'Confirm rental') }}</button>
        </section>
      </form>
      <EmptyState v-else-if="!live" :message="l('项目不存在', 'Project not found')" :action-label="l('查看出租项目', 'Browse rental projects')" @action="go('home')" />
      <DialogSheet v-if="result" :title="l('已提交', 'Submitted')" @close="result = null; back()">
        <p>{{ l('账号已提交，等待审核。审核通过后，首笔租金将于次日 12:00（新加坡时间）发放。', 'Your account is pending review. The first rental payment is scheduled for noon Singapore time on the day after approval.') }}</p>
        <button class="button button-primary full" type="button" @click="go('rental-records', result.id, true)">{{ l('查看', 'View record') }}</button>
      </DialogSheet>
    </template>
    <template v-else-if="route.name === 'terms'">
      <PageTitle :title="l('租赁条款', 'Rental terms')" />
      <LoadState v-if="live" :busy="remote.busy.value && !remote.data.value" :error="remote.error.value" @retry="remote.reload" />
      <article v-if="live ? remote.data.value : true" class="detail-document">
        <p v-if="live" class="content-copy">{{ remote.data.value.text }}</p>
        <ol v-else class="info-list"><li v-for="line in terms" :key="line[0]">{{ local(line) }}</li></ol>
      </article>
    </template>
    <template v-else>
      <PageTitle :title="l('出租记录', 'Rental records')" fallback="profile" />
      <LoadState v-if="live" :busy="remote.busy.value && !remote.data.value" :error="remote.error.value" @retry="remote.reload" />
      <p v-if="route.id === 'active' && records.length" class="inline-message">{{ l('仅显示出租中的账号', 'Showing active rentals') }}</p>
      <EmptyState v-if="!records.length && (!live || (remote.data.value && !remote.busy.value && !remote.error.value))"
        :message="route.id === 'active' ? l('暂无出租中的账号', 'No active rental accounts') : l('暂无出租记录', 'No rental records')"
        :action-label="route.id === 'active' ? l('查看全部记录', 'View all records') : l('查看出租项目', 'Browse rental projects')"
        @action="go(route.id === 'active' ? 'rental-records' : 'home')" />
      <article v-for="record in records" :id="record.id" :key="record.id" class="detail-record record-card" :class="{ focused: record.id === recordId }">
        <div class="row-between"><h2>{{ local(record.name ?? findRental(record.project).name) }}</h2><span class="tag" :data-tone="statusTone[record.status]">{{ local(status[record.status]) }}</span></div>
        <template v-if="record.status === 'pending'">
          <p class="small muted record-subline">{{ dateTime(record.time) }}</p>
          <div v-if="!live" class="action-row">
            <button class="text-button" @click="demo.reviewRental(record, true)">{{ l('测试审核通过', 'Approve test application') }}</button>
            <button class="text-button" @click="demo.reviewRental(record, false)">{{ l('测试审核驳回', 'Reject test application') }}</button>
          </div>
        </template>
        <p v-else-if="record.status === 'rejected'" class="small danger record-subline">{{ local(record.reason) }}</p>
        <dl v-else class="stats-list">
          <div><dt>{{ t('daily') }}</dt><dd>{{ dollars(record.daily) }}</dd></div>
          <div><dt>{{ t('days') }}</dt><dd>{{ record.days }} {{ t('unit') }}</dd></div>
        </dl>
      </article>
      <RecordPager v-if="live && remote.data.value?.meta" :page="page" :total-pages="remote.data.value.meta.last_page" :busy="remote.busy.value" @change="page = $event" />
    </template>
  </section>
</template>
