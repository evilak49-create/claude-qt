<script setup>
import { computed, nextTick, onMounted, onUnmounted, ref, watch } from 'vue'
import QRCode from 'qrcode'
import AppIcon from './AppIcon.vue'
import DialogSheet from './DialogSheet.vue'
import PageTitle from './PageTitle.vue'
import LoadState from './LoadState.vue'
import EmptyState from './EmptyState.vue'
import RecordPager from './RecordPager.vue'
import { demo } from './demo-platform.js'
import { moneyCents, withdrawalQuote } from './business-rules.js'
import { withdrawal } from './demo-data.js'
import { api, live, requestIdentity, server, useRemote } from './member-api.js'
import './deposit.css'

const { route, go, back, l, local, t, money, state, balance, drafts, dateTime, notify, copyText, submitWithdrawal, settleWithdrawal } = demo
const localPending = computed(() => state.pendingDeposits[0])
const token = ref(live ? '' : localPending.value?.token ?? '')
const network = ref(live ? '' : localPending.value?.network ?? '')
const qr = ref('')
const qrError = ref(false)
const depositPicker = ref('')
const depositCheck = ref(null)
const submittingDepositCheck = ref(false)
const depositCheckError = ref('')
const addressText = ref(drafts.payout ?? (!live && route.value.id === 'change' ? state.address : ''))
const addressError = ref('')
const payoutInput = ref(null)
const payoutTouched = ref(false)
const validPayoutAddress = computed(() => /^0x[a-fA-F0-9]{40}$/.test(addressText.value))
const payoutFormatError = computed(() => payoutTouched.value && addressText.value && !validPayoutAddress.value
  ? l('请输入有效的 BEP20 地址', 'Enter a valid BEP20 address') : '')
watch(addressText, () => { addressError.value = '' })
const amount = computed(() => moneyCents(drafts.withdrawal))
const error = ref('')
const confirmation = ref(null)
const direction = ref('all')
const page = ref(1)
const submitting = ref(false)
const identity = requestIdentity()
const remote = useRemote(() => route.value.name + ':' + direction.value + ':' + page.value, async () => {
  if (route.value.name === 'deposit') return api('deposits/methods')
  if (route.value.name === 'deposit-records') {
    const { data, meta } = await api('deposits/records', { envelope: true, query: { page: page.value } })
    return { records: data, meta }
  }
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
const tokenNames = { USDT: 'Tether', USDC: 'USD Coin' }
const networkNames = { TRC20: 'TRON', BEP20: 'BNB Chain' }
const networkIcons = { TRC20: 'network-tron', BEP20: 'network-bsc' }
const depositMethods = computed(() => route.value.name === 'deposit' && Array.isArray(remote.data.value) ? remote.data.value : [])
const tokens = computed(() => Object.keys(tokenNames).filter((coin) => !live || depositMethods.value.some((method) => method.token === coin)))
const networks = computed(() => Object.keys(networkNames).filter((chain) => !live || depositMethods.value.some((method) => method.network === chain && (!token.value || method.token === token.value))))
const selection = () => route.value.name === 'deposit' && tokens.value.includes(token.value) && networks.value.includes(network.value) ? token.value + ':' + network.value : null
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
  token.value && network.value ? 'LOCAL-TEST-' + token.value + '-' + network.value + '-RENT2026' : '')
const pending = computed(() => live ? remoteConfirming.data.value?.choice === selection() && remoteConfirming.data.value?.pending : localPending.value)
const checkingDeposit = computed(() => submittingDepositCheck.value || ['checking', 'chain_pending'].includes(depositCheck.value?.status))
const depositCheckMessage = computed(() => {
  if (depositCheckError.value) return depositCheckError.value
  if (depositCheck.value?.status === 'credited') {
    return l('充值已到账', 'Deposit credited') + ' +' + money(depositCheck.value.amount_cents) + ' USD'
  }
  if (depositCheck.value?.status === 'timed_out') {
    return l('暂未查询到到账记录，请核对转账网络和地址。', 'No deposit found yet. Check the transfer network and address.')
  }
  if (depositCheck.value?.status === 'chain_pending') {
    return l('已查到转账，等待链上确认。到账后余额将自动更新。', 'Transfer detected. Your balance will update after network confirmation.')
  }
  return ''
})
const payout = computed(() => live ? remote.data.value?.address || '' : state.address)
const settings = computed(() => {
  if (!live) return { ...withdrawal, enabled: true }
  const data = remote.data.value
  return data ? { minimum: data.minimum_cents, fee: data.fee_cents, enabled: data.enabled } : null
})
watch([settings, payout], ([loadedSettings, payoutAddress]) => {
  if (route.value.name === 'withdraw' && loadedSettings && !payoutAddress) go('payout-edit', 'withdraw', true)
}, { immediate: true })
const quote = computed(() => amount.value === null || !settings.value ? null : withdrawalQuote(amount.value, settings.value.fee))
const items = computed(() => live ? remote.data.value?.records ?? [] : state.ledger.filter((item) => direction.value === 'all' || (direction.value === 'income' ? item.amount > 0 : item.amount < 0)))
const depositHistory = computed(() => live ? remote.data.value?.records ?? [] : [
  ...state.pendingDeposits.map((item) => ({ ...item, status: 'confirming', detected_at: item.due - 6000 })),
  ...state.ledger.filter((item) => item.type === 'deposit').map((item) => ({ ...item, status: 'credited', amount_cents: item.amount, detected_at: item.time })),
])
const depositStatuses = { confirming: ['确认中', 'Confirming'], credited: ['已到账', 'Credited'], below_precision: ['未入账', 'Not credited'] }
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
    const image = await QRCode.toDataURL(live ? code : 'RENTAL-LOCAL-TEST:' + code, { width: 260, margin: 4 })
    if (code === address.value) qr.value = image
  } catch {
    if (code === address.value) qrError.value = true
  }
}

watch(address, generate, { immediate: true })

let checkRevision = 0
let loadingCheck = false
let demoCheckDeadline = 0
async function refreshDepositCheck() {
  const choice = selection()
  if (!choice || loadingCheck || submittingDepositCheck.value) return
  if (!live) {
    if (checkingDeposit.value && Date.now() >= demoCheckDeadline) depositCheck.value = { status: 'timed_out' }
    return
  }
  const revision = checkRevision
  loadingCheck = true
  try {
    const result = await api('deposits/checks', { query: selectParams(choice) })
    if (revision === checkRevision) depositCheck.value = result
  } catch { /* A failed status read is retried on the next poll. */ }
  finally { loadingCheck = false }
}

watch(selection, () => {
  checkRevision += 1
  depositCheck.value = null
  depositCheckError.value = ''
  refreshDepositCheck()
})

async function confirmDepositTransfer() {
  const choice = selection()
  if (!choice || !address.value || checkingDeposit.value) return
  checkRevision += 1
  depositCheckError.value = ''
  if (!live) {
    demoCheckDeadline = Date.now() + 180000
    depositCheck.value = { status: 'checking' }
    return
  }
  submittingDepositCheck.value = true
  try {
    depositCheck.value = await api('deposits/checks', { method: 'POST', body: selectParams(choice) })
  } catch {
    depositCheckError.value = l('暂时无法提交链上查询，请稍后重试。', 'Could not submit the transfer check. Try again shortly.')
  } finally { submittingDepositCheck.value = false }
}

function changeToken(value) {
  if (value !== token.value) network.value = ''
  token.value = value
}

const depositSteps = computed(() => [
  { key: 'token', title: l('选择代币', 'Choose a token'), value: token.value, names: tokenNames, options: tokens.value },
  { key: 'network', title: l('选择网络', 'Choose a network'), value: network.value, names: networkNames, options: networks.value },
])
const activeDepositStep = computed(() => depositSteps.value.find((step) => step.key === depositPicker.value))

function chooseDepositOption(value) {
  if (depositPicker.value === 'token') changeToken(value)
  else network.value = value
  depositPicker.value = ''
}

function copyDepositAddress() {
  if (address.value) copyText(address.value, l('地址已复制', 'Address copied'))
}

async function saveAddress() {
  if (submitting.value || !validPayoutAddress.value) return
  const addressRoute = route.value
  addressError.value = ''
  if (live) {
    submitting.value = true
    try { await api('payout-address', { method: 'PUT', body: { address: addressText.value } }) }
    catch (failure) { addressError.value = failure.message; return }
    finally { submitting.value = false }
  } else state.address = addressText.value
  drafts.payout = null
  notify(l('收款地址已保存', 'Payout address saved'))
  if (route.value !== addressRoute) return
  if (addressRoute.id === 'withdraw') go('withdraw', '', true)
  else back('payout-account')
}

async function pastePayoutAddress() {
  try {
    const value = (await navigator.clipboard.readText()).trim()
    addressError.value = value ? '' : l('剪贴板中没有可粘贴的文字。', 'There is no text to paste from your clipboard.')
    if (value) {
      addressText.value = value
      payoutTouched.value = true
    }
  } catch {
    addressError.value = l('无法读取剪贴板，请长按地址栏手动粘贴。', 'Clipboard access is unavailable. Press and hold the address field to paste.')
    payoutInput.value?.focus()
  }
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
let checkPoll
async function focusRecord() {
  if (route.value.name === 'ledger' && route.value.id) {
    await nextTick()
    document.getElementById(route.value.id)?.scrollIntoView({ block: 'nearest' })
  }
}
watch(remote.data, focusRecord)
onMounted(() => {
  if (route.value.name === 'deposit') {
    if (live) poll = setInterval(remoteConfirming.reload, 8000)
    refreshDepositCheck()
    checkPoll = setInterval(refreshDepositCheck, 3000)
  }
  if (live && ['ledger', 'deposit-records'].includes(route.value.name)) poll = setInterval(remote.reload, 12000)
  focusRecord()
})
onUnmounted(() => {
  checkRevision += 1
  clearInterval(poll)
  clearInterval(checkPoll)
})
</script>

<template>
  <section class="page-stack" :class="{ 'deposit-page': route.name === 'deposit', 'payout-edit-page': route.name === 'payout-edit' }">
    <template v-if="route.name === 'deposit'">
      <PageTitle :title="t('deposit')" class="deposit-toolbar">
        <button class="text-button" type="button" @click="go('deposit-records')">{{ l('充值记录', 'Deposit history') }}</button>
      </PageTitle>
      <LoadState v-if="live" :busy="remote.busy.value && !remote.data.value" :error="remote.error.value" @retry="remote.reload" />
      <EmptyState v-if="live && remote.data.value && !tokens.length && !remote.busy.value && !remote.error.value"
        :message="l('暂无开放的充值方式', 'No deposit methods are enabled')" :action-label="t('support')" @action="go('support')" />
      <section v-if="tokens.length" class="deposit-selection">
        <div v-for="(step, index) in depositSteps" :key="step.key" class="deposit-step">
          <h2><span aria-hidden="true">{{ index + 1 }}</span>{{ step.title }}</h2>
          <button class="deposit-choice" type="button" :data-deposit-trigger="step.key"
            aria-haspopup="dialog" :aria-expanded="depositPicker === step.key" :aria-label="[step.title, step.value].filter(Boolean).join(' · ')"
            :disabled="checkingDeposit || (step.key === 'network' && !token) || (!live && !!pending)" @click="depositPicker = step.key">
            <AppIcon v-if="networkIcons[step.value]" :name="networkIcons[step.value]" class="deposit-option-mark" />
            <span v-else-if="step.value" class="deposit-option-mark" aria-hidden="true">{{ step.value === 'USDT' ? '₮' : '$' }}</span>
            <AppIcon v-else :name="step.key === 'token' ? 'wallet' : 'layers'" class="deposit-option-mark deposit-option-placeholder" />
            <span class="deposit-option-name">
              <strong>{{ step.value || l('请选择', 'Select') }}</strong>
              <small v-if="step.value">{{ step.names[step.value] }}</small>
            </span>
            <AppIcon name="chevron" class="deposit-choice-chevron" />
          </button>
        </div>
      </section>
      <DialogSheet v-if="activeDepositStep" :title="activeDepositStep.title" @close="depositPicker = ''">
        <div class="deposit-options">
          <button v-for="item in activeDepositStep.options" :key="item" type="button" class="deposit-choice"
            :data-deposit-option="item" :aria-pressed="activeDepositStep.value === item" @click="chooseDepositOption(item)">
            <AppIcon v-if="networkIcons[item]" :name="networkIcons[item]" class="deposit-option-mark" />
            <span v-else class="deposit-option-mark" aria-hidden="true">{{ item === 'USDT' ? '₮' : '$' }}</span>
            <span class="deposit-option-name"><strong>{{ item }}</strong><small>{{ activeDepositStep.names[item] }}</small></span>
            <AppIcon v-if="activeDepositStep.value === item" name="check" class="deposit-option-check" />
          </button>
        </div>
      </DialogSheet>
      <LoadState v-if="live" :busy="remoteAddress.busy.value" :error="remoteAddress.error.value" @retry="remoteAddress.reload" />
      <section v-if="tokens.length" class="deposit-payment" aria-labelledby="deposit-payment-heading">
        <header class="deposit-payment-header">
          <h2 id="deposit-payment-heading">{{ token || l('充值地址', 'Deposit address') }}</h2>
          <span v-if="network" class="tag">{{ network }}</span>
        </header>
        <p class="deposit-instruction">{{ l('扫码或复制地址进行充值', 'Scan the code or copy the address to deposit') }}</p>
        <div class="deposit-qr-slot" :class="{ 'has-qr': qr }">
          <img v-if="qr" :src="qr" :alt="l('充值二维码', 'Deposit QR code')" />
          <p v-else-if="address" class="small muted">{{ qrError ? l('二维码加载失败', 'QR code failed to load') : l('正在生成二维码…', 'Loading QR code…') }}</p>
          <AppIcon v-else name="wallet" />
        </div>
        <div class="deposit-address-block">
          <p class="deposit-address-label">{{ l('充值地址', 'Deposit address') }}</p>
          <div class="deposit-address-row">
            <p class="deposit-address" :class="{ address }" dir="auto">{{ address || l('选择代币和网络后显示', 'Select a token and network to show the address') }}</p>
            <button type="button" class="deposit-copy-icon" :disabled="!address"
              :aria-label="l('复制充值地址', 'Copy deposit address')" @click="copyDepositAddress">
              <AppIcon name="copy-address" />
            </button>
          </div>
        </div>
        <button class="button button-primary full deposit-confirm" type="button"
          :class="{ 'is-checking': checkingDeposit }" :aria-busy="checkingDeposit"
          :disabled="!address || checkingDeposit" @click="confirmDepositTransfer">
          <span>{{ checkingDeposit ? l('确认中', 'Confirming') : l('我已转账', 'I have transferred') }}</span>
        </button>
        <p v-if="depositCheckMessage" class="deposit-check-message" :data-status="depositCheckError ? 'error' : depositCheck?.status" role="status">{{ depositCheckMessage }}</p>
        <p class="deposit-reminder">{{ l('转出平台必须选择相同的代币和网络。', 'The sending platform must use the same token and network.') }}</p>
        <p v-if="pending && !checkingDeposit && !depositCheckMessage" class="deposit-confirming" role="status">{{ l('充值确认中', 'Deposit confirming') }}</p>
      </section>
    </template>

    <template v-else-if="route.name === 'deposit-records'">
      <PageTitle :title="l('充值记录', 'Deposit history')" fallback="deposit" />
      <LoadState v-if="live" :busy="remote.busy.value && !remote.data.value" :error="remote.error.value" @retry="remote.reload" />
      <EmptyState v-if="!depositHistory.length && (!live || (remote.data.value && !remote.busy.value && !remote.error.value))"
        :message="l('暂无充值记录', 'No deposits yet')" :action-label="l('去充值', 'Go to deposit')" @action="back('deposit')" />
      <article v-for="record in depositHistory" :key="record.id" class="detail-record record-card deposit-record">
        <header class="row-between">
          <h2>{{ record.token ? [record.token, record.network].filter(Boolean).join(' · ') : t('deposit') }}</h2>
          <span class="tag" :data-tone="record.status === 'credited' ? 'positive' : record.status === 'confirming' ? 'pending' : undefined">
            {{ local(depositStatuses[record.status] ?? depositStatuses.below_precision) }}
          </span>
        </header>
        <div class="row-between">
          <time v-if="record.detected_at" class="small muted">{{ dateTime(new Date(record.detected_at)) }}</time>
          <strong v-if="record.amount_cents != null" class="positive">+{{ money(record.amount_cents) }} USD</strong>
          <small v-else-if="record.status === 'confirming' && record.required_confirmations" class="muted">
            {{ l('确认进度', 'Confirmations') }} {{ record.confirmations }}/{{ record.required_confirmations }}
          </small>
        </div>
      </article>
      <RecordPager v-if="live && remote.data.value?.meta" :page="page" :total-pages="remote.data.value.meta.last_page" :busy="remote.busy.value" @change="page = $event" />
    </template>

    <template v-else-if="route.name === 'withdraw'">
      <PageTitle :title="t('withdraw')" />
      <p v-if="!live" class="inline-message">{{ l('仅本地测试 · 此操作只更新本地记录。', 'Local testing only. This action updates local records.') }}</p>
      <LoadState v-if="live" :busy="remote.busy.value" :error="remote.error.value" @retry="remote.reload" />
      <p v-if="live && settings && !settings.enabled" class="inline-message">{{ l('提现暂未开放', 'Withdrawals are currently unavailable') }}</p>

      <form v-if="settings && payout" class="withdraw-flow" @submit.prevent="previewWithdrawal">
        <div class="withdraw-balance">
          <dl>
            <dt>{{ t('balance') }}</dt>
            <dd>{{ money(balance) }} <small>USD</small></dd>
          </dl>
          <span class="tag">USDT · BEP20</span>
        </div>

        <section class="withdraw-recipient" aria-labelledby="withdraw-recipient-heading">
          <span class="withdraw-recipient-icon"><AppIcon name="wallet" /></span>
          <div class="withdraw-recipient-details">
            <h2 id="withdraw-recipient-heading">{{ l('收款地址', 'Payout address') }}</h2>
            <p class="address">{{ payout }}</p>
          </div>
        </section>

        <div class="withdraw-amount-card">
          <label for="withdrawal-amount">{{ l('提现金额', 'Withdrawal amount') }}</label>
          <div class="withdraw-amount-input">
            <input
              id="withdrawal-amount"
              v-model="drafts.withdrawal"
              inputmode="decimal"
              autocomplete="off"
              placeholder="0.00"
              :aria-invalid="Boolean(amountError)"
              :aria-describedby="amountError ? 'withdraw-minimum withdraw-amount-error' : 'withdraw-minimum'"
            />
            <span>USDT</span>
          </div>
          <dl class="withdraw-amount-limits">
            <div id="withdraw-minimum"><dt>{{ l('最低提现金额', 'Minimum withdrawal') }}</dt><dd>{{ money(settings.minimum) }} USDT</dd></div>
            <div><dt>{{ l('单笔手续费', 'Fee') }}</dt><dd>{{ money(settings.fee) }} USD</dd></div>
          </dl>
          <p v-if="amountError" id="withdraw-amount-error" class="inline-message danger" role="alert">{{ amountError }}</p>
        </div>

        <p v-if="!confirmation && error" class="inline-message danger" role="alert">{{ error }}</p>
        <button class="button button-primary full" type="submit" :disabled="!payout || !amount || !!amountError || submitting || !settings.enabled">
          {{ submitting ? l('正在核对…', 'Checking…') : l('下一步', 'Continue') }}
        </button>
      </form>

      <DialogSheet v-if="confirmation" class="withdraw-confirmation" :title="l('确认提现', 'Confirm withdrawal')" @close="confirmation = null">
        <dl class="withdraw-confirmation-receipt">
          <dt>{{ l('实际到账', 'Amount received') }}</dt>
          <dd>{{ money(quote.amount) }} <small>USDT</small></dd>
        </dl>
        <dl class="stats-list withdraw-confirmation-details">
          <div><dt>{{ l('代币与网络', 'Token and network') }}</dt><dd>USDT · BEP20</dd></div>
          <div class="withdraw-confirmation-address"><dt>{{ l('收款地址', 'Payout address') }}</dt><dd class="address">{{ confirmation.address }}</dd></div>
          <div><dt>{{ l('提现金额', 'Withdrawal amount') }}</dt><dd>{{ money(quote.amount) }} USDT</dd></div>
          <div><dt>{{ l('单笔手续费', 'Fee') }}</dt><dd>{{ money(confirmation.fee) }} USD</dd></div>
          <div class="withdraw-confirmation-debit"><dt>{{ l('总扣款', 'Total debit') }}</dt><dd>{{ money(quote.amount + confirmation.fee) }} USD</dd></div>
        </dl>
        <p v-if="error || amountError" class="inline-message danger" role="alert">{{ error || amountError }}</p>
        <button class="button button-primary full" type="button" :disabled="submitting || !confirmation.address || (live ? !confirmation.canSubmit : !!amountError)" @click="withdraw">
          {{ submitting ? l('提交中…', 'Submitting…') : l('确认提现', 'Confirm withdrawal') }}
        </button>
      </DialogSheet>
    </template>

    <template v-else-if="route.name === 'payout-account'">
      <PageTitle :title="l('收款账户', 'Payout account')" fallback="profile" />
      <LoadState v-if="live" :busy="remote.busy.value" :error="remote.error.value" @retry="remote.reload" />
      <section v-if="payout" class="detail-panel detail-payment">
        <header class="detail-banner">
          <span class="detail-icon"><AppIcon name="wallet" /></span>
          <h2>BEP20</h2>
        </header>
        <p class="address">{{ payout }}</p>
        <button class="button button-primary full" :disabled="live && remote.busy.value" @click="drafts.payout = payout; go('payout-edit', 'change')">{{ l('修改收款地址', 'Edit payout address') }}</button>
      </section>
      <EmptyState v-else-if="!live || (remote.data.value && !remote.busy.value && !remote.error.value)"
        :message="l('尚未绑定收款地址', 'No payout address has been saved')" :action-label="l('添加收款账户', 'Add payout account')"
        @action="drafts.payout = ''; go('payout-edit')" />
    </template>
    <template v-else-if="route.name === 'payout-edit'">
      <PageTitle :title="route.id === 'change' ? l('修改收款地址', 'Edit payout address') : l('添加收款账户', 'Add payout account')" :fallback="route.id === 'withdraw' ? 'profile' : 'payout-account'" />
      <form class="payout-edit-form" @submit.prevent="saveAddress">
        <section class="payout-network-card" aria-labelledby="payout-network-name">
          <span class="payout-network-icon"><AppIcon name="network-bsc" /></span>
          <div><h2 id="payout-network-name">BEP20</h2><p>BNB Smart Chain</p></div>
          <span class="payout-network-badge">{{ l('收款网络', 'Payout network') }}</span>
        </section>

        <div class="payout-address-field">
          <div class="payout-field-heading">
            <label for="payout-address">{{ l('BEP20 收款地址', 'BEP20 payout address') }}</label>
            <button type="button" class="payout-address-help" @click="drafts.payout = addressText; go('article', 'bep20')">
              <AppIcon name="info" />{{ l('如何获得地址', 'Find my address') }}
            </button>
          </div>
          <div class="payout-input-row">
            <input id="payout-address" ref="payoutInput" v-model.trim="addressText" dir="ltr" autocomplete="off" autocapitalize="none" spellcheck="false"
              :placeholder="l('请输入或粘贴 0x 开头的地址', 'Enter or paste an address starting with 0x')"
              :aria-invalid="Boolean(payoutFormatError)" :aria-describedby="payoutFormatError || addressError ? 'payout-address-format payout-address-error' : 'payout-address-format'"
              :disabled="submitting" required @blur="payoutTouched = true" />
            <button type="button" class="payout-paste" :disabled="submitting" @click="pastePayoutAddress">
              <AppIcon name="copy-address" />{{ l('粘贴', 'Paste') }}
            </button>
          </div>
          <p id="payout-address-format">{{ l('以 0x 开头，共 42 位字符', 'Starts with 0x and contains 42 characters') }}</p>
          <p v-if="payoutFormatError || addressError" id="payout-address-error" role="alert">{{ addressError || payoutFormatError }}</p>
        </div>

        <aside class="payout-address-warning">
          <h2><AppIcon name="info" />{{ l('请仔细核对', 'Double-check your address') }}</h2>
          <ul>
            <li>{{ l('仅支持', 'Use only the') }} <strong>BEP20（BNB Smart Chain）</strong>{{ l('网络地址。', ' network.') }}</li>
            <li>{{ l('地址填写错误可能导致资产无法找回。', 'Funds sent to an incorrect address may be unrecoverable.') }}</li>
          </ul>
        </aside>

        <button class="button button-primary full payout-save" type="submit" :disabled="!validPayoutAddress || submitting">
          {{ submitting ? l('保存中…', 'Saving…') : l('保存', 'Save') }}
        </button>
      </form>
    </template>

    <template v-else>
      <PageTitle :title="l('资金明细', 'Balance history')" fallback="profile" />
      <LoadState v-if="live" :busy="remote.busy.value" :error="remote.error.value" @retry="remote.reload" />
      <div class="choice-row detail-filter"><button v-for="[id, zh, en] in [['all', '全部', 'All'], ['income', '收入', 'Income'], ['outgo', '支出', 'Outgo']]" :key="id" :aria-pressed="direction === id" @click="direction = id; page = 1">{{ l(zh, en) }}</button></div>
      <EmptyState v-if="!items.length && (!live || (remote.data.value && !remote.busy.value && !remote.error.value))"
        :message="l('暂无资金记录', 'No balance records')"
        :action-label="direction === 'all' ? l('返回个人中心', 'Back to profile') : l('查看全部记录', 'View all records')"
        @action="direction === 'all' ? go('profile') : (direction = 'all', page = 1)" />
      <article v-for="item in items" :id="item.id" :key="item.id" class="detail-record record-card" :class="{ focused: item.id === route.id }">
        <div class="row-between"><div class="detail-ledger-label"><span class="detail-icon"><AppIcon :name="item.amount > 0 ? 'deposit' : 'withdraw'" /></span><h2>{{ demo.local(types[item.type] ?? [item.type, item.type]) }}</h2></div><strong :class="{ positive: item.amount > 0 }">{{ item.amount > 0 ? '+' : '−' }}{{ money(Math.abs(item.amount)) }} USD</strong></div>
        <div class="row-between small muted record-subline"><time>{{ dateTime(item.time) }}</time><span v-if="statuses[item.status]" class="tag" :data-tone="statusTone[item.status]">{{ demo.local(statuses[item.status]) }}</span></div>
        <div v-if="!live && item.status === 'processing'" class="action-row">
          <button class="text-button" @click="settleWithdrawal(item, true)">{{ l('测试转账成功', 'Mark test payout successful') }}</button>
          <button class="text-button" @click="settleWithdrawal(item, false)">{{ l('测试失败退款', 'Refund test payout') }}</button>
        </div>
      </article>
      <RecordPager v-if="live && remote.data.value?.meta" :page="page" :total-pages="remote.data.value.meta.last_page" :busy="remote.busy.value" @change="page = $event" />
    </template>
  </section>
</template>

<style src="./withdrawal.css"></style>
