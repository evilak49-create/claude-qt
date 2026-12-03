<script setup>
import { computed, nextTick, onMounted, onUnmounted, ref, watch } from 'vue'
import QRCode from 'qrcode'
import DialogSheet from './DialogSheet.vue'
import PageTitle from './PageTitle.vue'
import LoadState from './LoadState.vue'
import RecordPager from './RecordPager.vue'
import { demo } from './demo-platform.js'
import { moneyCents, withdrawalQuote } from './business-rules.js'
import { withdrawal } from './demo-data.js'
import { api, live, requestIdentity, server, useRemote } from './member-api.js'

const { route, go, back, l, t, money, state, balance, drafts, dateTime, notify, copyText, simulateDeposit, submitWithdrawal, settleWithdrawal } = demo
const localPending = computed(() => state.pendingDeposits[0])
const token = ref(live ? '' : localPending.value?.token ?? '')
const network = ref(live ? '' : localPending.value?.network ?? '')
const qr = ref('')
const qrError = ref(false)
const creditAmount = ref('50')
const creditCents = computed(() => moneyCents(creditAmount.value))
const addressText = ref(drafts.payout ?? (!live && route.value.id === 'change' ? state.address : ''))
const addressError = ref('')
const amount = computed(() => moneyCents(drafts.withdrawal))
const error = ref('')
const confirmation = ref(null)
const direction = ref('all')
const page = ref(1)
const submitting = ref(false)
const identity = requestIdentity()
const remote = useRemote(() => route.value.name + ':' + direction.value + ':' + page.value, async () => {
  if (route.value.name === 'deposit') return api('deposits/methods')
  if (route.value.name === 'withdraw') {
    const result = await api('withdrawals/settings')
    server.balance = result.balance_cents
    return result
  }
  if (route.value.name === 'ledger') {
    const { data, meta } = await api('wallet/entries', { envelope: true, query: { direction: direction.value === 'outgo' ? 'expense' : direction.value, page: page.value, per_page: 25 } })
    if (page.value === 1 && direction.value === 'all' && route.value.id && !data.some((row) => String(row.id) === route.value.id)) data.unshift(await api('wallet/entries/' + route.value.id))
    return { records: data.map(walletEntry), meta }
  }
  return api('payout-address')
})
const tokens = computed(() => live ? [...new Set((remote.data.value ?? []).map((row) => row.token))] : ['USDT', 'USDC'])
const networks = computed(() => live ? (remote.data.value ?? []).filter((row) => row.token === token.value).map((row) => row.network) : ['TRC20', 'BEP20'])
const selection = () => route.value.name === 'deposit' && token.value && network.value ? token.value + ':' + network.value : null
const selectParams = (choice) => { const [token, network] = choice.split(':'); return { token, network } }
const remoteAddress = useRemote(selection, async (choice) => {
  const result = await api('deposits/address', { method: 'POST', body: selectParams(choice) })
  return { choice, address: result.address }
})
const remoteConfirming = useRemote(selection, async (choice) => {
  const result = await api('deposits/status', { query: selectParams(choice) })
  return { choice, pending: result.confirming.length > 0 }
})
const address = computed(() => live ? (remoteAddress.data.value?.choice === selection() ? remoteAddress.data.value.address : '') :
  token.value && network.value ? 'DEMO-' + token.value + '-' + network.value + '-RENT2026' : '')
const pending = computed(() => live ? remoteConfirming.data.value?.choice === selection() && remoteConfirming.data.value?.pending : localPending.value)
const payout = computed(() => live ? remote.data.value?.address || '' : state.address)
const settings = computed(() => {
  if (!live) return { ...withdrawal, enabled: true }
  const data = remote.data.value
  return data ? { minimum: data.minimum_cents, fee: data.fee_cents, enabled: data.enabled } : null
})
const quote = computed(() => amount.value === null || !settings.value ? null : withdrawalQuote(amount.value, settings.value.fee))
const items = computed(() => live ? remote.data.value?.records ?? [] : state.ledger.filter((item) => direction.value === 'all' || (direction.value === 'income' ? item.amount > 0 : item.amount < 0)))
const types = {
  deposit: ['充值', 'Deposit'], withdraw: ['提现', 'Withdrawal'], refund: ['提现退款', 'Withdrawal refund'], invest: ['投资扣款', 'Investment purchase'],
  rentalIncome: ['出租租金', 'Rent credited'], investmentIncome: ['投资到账', 'Investment payout'], teamReward: ['团队返佣', 'Team commission'],
  eventReward: ['活动奖励', 'Event reward'], rankReward: ['代理争霸奖金', 'Ranking prize'], eggReward: ['砸金蛋奖励', 'Golden egg reward'],
}
const statuses = { processing: ['处理中', 'Processing'], paid: ['已到账', 'Paid'], failed: ['失败', 'Failed'] }
const statusTone = { processing: 'pending', paid: 'positive', failed: 'danger' }
function walletEntry(row) {
  const translations = { withdrawal: 'withdraw', withdrawal_refund: 'refund', investment_purchase: 'invest', rental: 'rentalIncome', investment: 'investmentIncome', commission: 'teamReward' }
  const activities = { golden_egg: 'eggReward', agent_contest: 'rankReward', invite_task: 'eventReward' }
  return { id: String(row.id), type: row.type === 'activity_reward' ? activities[row.activity_kind] ?? 'eventReward' : translations[row.type] ?? row.type,
    amount: row.amount_cents, time: Date.parse(row.created_at), status: row.status === 'posted' ? '' : row.status === 'completed' ? 'paid' : row.status }
}
const amountError = computed(() => {
  if (!drafts.withdrawal || !settings.value) return ''
  if (amount.value === null) return l('请输入最多两位小数的金额', 'Enter an amount with at most two decimals')
  if (amount.value < settings.value.minimum) return l('低于最低提现金额', 'Below the minimum withdrawal')
  if (amount.value + settings.value.fee > balance.value) return l('可用余额不足以支付金额和手续费', 'Balance cannot cover the amount and the fee')
  return ''
})

async function generate(code) {
  qr.value = ''
  qrError.value = false
  if (!code) return
  try {
    const image = await QRCode.toDataURL(live ? code : 'RENTAL-DEMO:' + code, { width: 172, margin: 2 })
    if (code === address.value) qr.value = image
  } catch {
    if (code === address.value) qrError.value = true
  }
}

watch(address, generate, { immediate: true })

function changeToken(value) {
  if (value !== token.value) network.value = ''
  token.value = value
}

async function saveAddress() {
  if (submitting.value) return
  if (!/^0x[a-fA-F0-9]{40}$/.test(addressText.value)) {
    addressError.value = l('请输入有效的 BEP20 地址', 'Enter a valid BEP20 address')
    return
  }
  if (live) {
    submitting.value = true
    try { await api('payout-address', { method: 'PUT', body: { address: addressText.value } }) }
    catch (failure) { addressError.value = failure.message; return }
    finally { submitting.value = false }
  } else state.address = addressText.value
  drafts.payout = null
  notify(l('收款地址已保存', 'Payout address saved'))
  back('payout-account')
}

async function previewWithdrawal() {
  if (submitting.value || !payout.value || !quote.value || amountError.value || !settings.value?.enabled) return
  error.value = ''
  if (live) {
    submitting.value = true
    try {
      const result = await api('withdrawals/quote', { method: 'POST', body: { amount_cents: amount.value } })
      server.balance = result.balance_cents
      confirmation.value = { address: result.address, fee: result.fee_cents, canSubmit: result.can_submit }
      identity.reset()
    } catch (failure) { error.value = failure.message }
    finally { submitting.value = false }
    return
  }
  confirmation.value = { address: state.address, fee: withdrawal.fee }
}

async function withdraw() {
  if (submitting.value || !confirmation.value || !quote.value || (live ? !confirmation.value.canSubmit : amountError.value)) return
  if (live) {
    submitting.value = true
    error.value = ''
    const body = { amount_cents: amount.value, confirmed_address: confirmation.value.address, confirmed_fee_cents: confirmation.value.fee }
    try {
      const entry = await api('withdrawals', { method: 'POST', body, requestId: identity.get(body) })
      server.balance = entry.balance_cents
      identity.reset()
      confirmation.value = null
      drafts.withdrawal = ''
      go('ledger', String(entry.wallet_entry_id), true)
    } catch (failure) {
      error.value = failure.message
      if (failure.code === 'withdrawal_quote_changed' && failure.details) {
        const updated = failure.details
        server.balance = updated.balance_cents
        confirmation.value = { address: updated.address, fee: updated.fee_cents, canSubmit: updated.can_submit }
      }
    } finally { submitting.value = false }
    return
  }
  const result = submitWithdrawal(amount.value, confirmation.value)
  if (result.error) {
    error.value = result.error
    confirmation.value = { address: state.address, fee: withdrawal.fee }
    return
  }
  confirmation.value = null
  drafts.withdrawal = ''
  go('ledger', result.id, true)
}

let poll
async function focusRecord() {
  if (route.value.name === 'ledger' && route.value.id) {
    await nextTick()
    document.getElementById(route.value.id)?.scrollIntoView({ block: 'nearest' })
  }
}
watch(remote.data, focusRecord)
onMounted(() => {
  if (live && route.value.name === 'deposit') poll = setInterval(remoteConfirming.reload, 8000)
  if (live && route.value.name === 'ledger') poll = setInterval(remote.reload, 12000)
  focusRecord()
})
onUnmounted(() => clearInterval(poll))
</script>

<template>
  <section class="page-stack">
    <template v-if="route.name === 'deposit'">
      <PageTitle :title="t('deposit')" />
      <p v-if="!live" class="inline-message">{{ l('演示充值 · 下方地址和二维码仅供预览，请勿转账。', 'Demo deposit. The address and QR code are for preview only.') }}</p>
      <LoadState v-if="live" :busy="remote.busy.value && !remote.data.value" :error="remote.error.value" @retry="remote.reload" />
      <p v-if="live && remote.data.value && !tokens.length" class="empty-state">{{ l('暂无开放的充值方式', 'No deposit methods are enabled') }}</p>
      <section class="panel-card form-stack">
        <div>
          <h2>{{ l('选择代币', 'Choose a token') }}</h2>
          <div class="choice-row"><button v-for="item in tokens" :key="item" :disabled="!live && !!pending" :aria-pressed="item === token" @click="changeToken(item)">{{ item }}</button></div>
        </div>
        <div v-if="token">
          <h2>{{ l('选择网络', 'Choose a network') }}</h2>
          <div class="choice-row"><button v-for="item in networks" :key="item" :disabled="!live && !!pending" :aria-pressed="item === network" @click="network = item">{{ item }}</button></div>
        </div>
        <LoadState v-if="live" :busy="remoteAddress.busy.value" :error="remoteAddress.error.value" @retry="remoteAddress.reload" />
        <div v-if="address">
          <h2>{{ token }} · {{ network }}</h2>
          <img v-if="qr" :src="qr" class="qr" :alt="live ? l('充值二维码', 'Deposit QR code') : l('演示充值二维码', 'Demo deposit QR code')" />
          <p v-else class="small muted">{{ qrError ? l('二维码加载失败', 'QR code failed to load') : l('正在生成二维码…', 'Loading QR code…') }}</p>
          <p class="address">{{ address }}</p>
          <button class="text-button" @click="copyText(address, l('地址已复制', 'Address copied'))">{{ l('复制地址', 'Copy address') }}</button>
          <p class="small muted">{{ l('转出平台必须选择相同的代币和网络。', 'The sending platform must use the same token and network.') }}</p>
        </div>
        <p v-if="pending" class="inline-message" role="status">{{ l('充值确认中', 'Deposit confirming') }}</p>
        <template v-else-if="!live && address">
          <label>{{ l('模拟到账金额（USD）', 'Simulated credit amount (USD)') }}<input v-model="creditAmount" inputmode="decimal" /></label>
          <button class="button button-primary full" :disabled="!creditCents" @click="simulateDeposit(creditCents, token, network)">{{ l('模拟充值到账', 'Simulate a deposit') }}</button>
        </template>
      </section>
    </template>

    <template v-else-if="route.name === 'withdraw'">
      <PageTitle :title="t('withdraw')" />
      <p v-if="!live" class="inline-message">{{ l('演示提现 · 此流程只更新本地记录。', 'Demo withdrawal. This flow updates local records only.') }}</p>
      <LoadState v-if="live" :busy="remote.busy.value" :error="remote.error.value" @retry="remote.reload" />
      <p v-if="live && settings && !settings.enabled" class="inline-message">{{ l('提现暂未开放', 'Withdrawals are currently unavailable') }}</p>
      <form v-if="settings" class="panel-card form-stack" @submit.prevent="previewWithdrawal">
        <div class="row-between"><h2>USDT · BEP20</h2><span class="tag">{{ t('balance') }} {{ money(balance) }}</span></div>
        <div><p class="small muted">{{ l('收款地址', 'Payout address') }}</p><p v-if="payout" class="address">{{ payout }}</p>
          <button v-else type="button" class="text-button" @click="drafts.payout = ''; go('payout-edit', 'withdraw')">{{ l('添加收款账户', 'Add payout account') }}</button></div>
        <label>{{ l('提现金额（USDT）', 'Withdrawal amount (USDT)') }}<input v-model="drafts.withdrawal" inputmode="decimal" autocomplete="off" /></label>
        <p class="small muted">{{ l('最低提现金额', 'Minimum withdrawal') }} {{ money(settings.minimum) }} USDT</p>
        <p v-if="amountError" class="inline-message danger" role="alert">{{ amountError }}</p>
        <p v-if="!confirmation && error" class="inline-message danger" role="alert">{{ error }}</p>
        <button class="button button-primary full" type="submit" :disabled="!payout || !amount || !!amountError || submitting || !settings.enabled">{{ l('下一步', 'Continue') }}</button>
      </form>
      <DialogSheet v-if="confirmation" :title="l('确认提现', 'Confirm withdrawal')" @close="confirmation = null">
        <dl class="stats-list">
          <div><dt>{{ l('代币与网络', 'Token and network') }}</dt><dd>USDT · BEP20</dd></div>
          <div><dt>{{ l('收款地址', 'Payout address') }}</dt><dd class="address">{{ confirmation.address }}</dd></div>
          <div><dt>{{ l('提现金额', 'Withdrawal amount') }}</dt><dd>{{ money(quote.amount) }} USDT</dd></div>
          <div><dt>{{ l('单笔手续费', 'Fee') }}</dt><dd>{{ money(confirmation.fee) }} USD</dd></div>
          <div><dt>{{ l('总扣款', 'Total debit') }}</dt><dd>{{ money(quote.amount + confirmation.fee) }} USD</dd></div>
          <div><dt>{{ l('实际到账', 'Amount received') }}</dt><dd class="positive">{{ money(quote.amount) }} USDT</dd></div>
        </dl>
        <p v-if="error || amountError" class="inline-message danger" role="alert">{{ error || amountError }}</p>
        <button class="button button-primary full" :disabled="submitting || !confirmation.address || (live ? !confirmation.canSubmit : !!amountError)" @click="withdraw">{{ l('确认提现', 'Confirm withdrawal') }}</button>
      </DialogSheet>
    </template>

    <template v-else-if="route.name === 'payout-account'">
      <PageTitle :title="l('收款账户', 'Payout account')" fallback="profile" />
      <LoadState v-if="live" :busy="remote.busy.value" :error="remote.error.value" @retry="remote.reload" />
      <section class="panel-card">
        <h2>BEP20</h2>
        <p v-if="payout" class="address">{{ payout }}</p>
        <p v-else class="muted">{{ l('尚未绑定收款地址', 'No payout address has been saved') }}</p>
        <button class="button button-primary full" :disabled="live && remote.busy.value" @click="drafts.payout = payout; go('payout-edit', payout ? 'change' : '')">{{ payout ? l('修改收款地址', 'Edit payout address') : l('添加收款账户', 'Add payout account') }}</button>
      </section>
    </template>
    <template v-else-if="route.name === 'payout-edit'">
      <PageTitle :title="route.id === 'change' ? l('修改收款地址', 'Edit payout address') : l('添加收款账户', 'Add payout account')" :fallback="route.id === 'withdraw' ? 'withdraw' : 'payout-account'" />
      <form class="panel-card form-stack" @submit.prevent="saveAddress">
        <label>{{ l('BEP20 收款地址', 'BEP20 payout address') }}<input v-model.trim="addressText" autocomplete="off" placeholder="0x…" required /></label>
        <button type="button" class="text-button" @click="drafts.payout = addressText; go('article', 'bep20')">{{ l('如何获得 BEP20 地址', 'How to find a BEP20 address') }}</button>
        <p v-if="addressError" class="inline-message danger" role="alert">{{ addressError }}</p>
        <button class="button button-primary full" type="submit" :disabled="submitting">{{ l('保存', 'Save') }}</button>
      </form>
    </template>

    <template v-else>
      <PageTitle :title="l('资金明细', 'Balance history')" fallback="profile" />
      <LoadState v-if="live" :busy="remote.busy.value" :error="remote.error.value" @retry="remote.reload" />
      <div class="choice-row"><button v-for="[id, zh, en] in [['all', '全部', 'All'], ['income', '收入', 'Income'], ['outgo', '支出', 'Outgo']]" :key="id" :aria-pressed="direction === id" @click="direction = id; page = 1">{{ l(zh, en) }}</button></div>
      <p v-if="!items.length && (!live || remote.data.value)" class="empty-state">{{ l('暂无资金记录', 'No balance records') }}</p>
      <article v-for="item in items" :id="item.id" :key="item.id" class="panel-card record-card" :class="{ focused: item.id === route.id }">
        <div class="row-between"><h2>{{ demo.local(types[item.type] ?? [item.type, item.type]) }}</h2><strong :class="{ positive: item.amount > 0 }">{{ item.amount > 0 ? '+' : '−' }}{{ money(Math.abs(item.amount)) }} USD</strong></div>
        <div class="row-between small muted record-subline"><time>{{ dateTime(item.time) }}</time><span v-if="statuses[item.status]" class="tag" :data-tone="statusTone[item.status]">{{ demo.local(statuses[item.status]) }}</span></div>
        <div v-if="!live && item.status === 'processing'" class="action-row">
          <button class="text-button" @click="settleWithdrawal(item, true)">{{ l('模拟转账成功', 'Simulate payout success') }}</button>
          <button class="text-button" @click="settleWithdrawal(item, false)">{{ l('模拟失败退款', 'Simulate a refund') }}</button>
        </div>
      </article>
      <RecordPager v-if="live && remote.data.value?.meta" :page="page" :total-pages="remote.data.value.meta.last_page" :busy="remote.busy.value" @change="page = $event" />
    </template>
  </section>
</template>
