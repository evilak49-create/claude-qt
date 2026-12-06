<script setup>
import { computed, nextTick, onMounted, onUnmounted, reactive, ref, watch } from 'vue'
import QRCode from 'qrcode'
import AppIcon from './AppIcon.vue'
import OrderNumber from './OrderNumber.vue'
import OrderNumberSearch from './OrderNumberSearch.vue'
import DialogSheet from './DialogSheet.vue'
import PageTitle from './PageTitle.vue'
import LoadState from './LoadState.vue'
import EmptyState from './EmptyState.vue'
import RecordPager from './RecordPager.vue'
import LedgerRangeSheet from './LedgerRangeSheet.vue'
import { demo } from './demo-platform.js'
import { moneyCents, singaporeDate, withdrawalQuote } from './business-rules.js'
import { withdrawal } from './demo-data.js'
import { api, getApiRetryAfter, getDepositAddress, live, requestIdentity, server, useRemote } from './member-api.js'
import './deposit.css'
import './ledger.css'

const emit = defineEmits(['depositCheckCredited'])
const { route, go, back, l, local, t, money, state, balance, drafts, dateTime, notify, copyText, submitWithdrawal, settleWithdrawal } = demo
const localPending = computed(() => state.pendingDeposits[0])
const depositToken = 'USDT'
const network = ref(live ? '' : localPending.value?.network ?? '')
const qr = ref('')
const qrError = ref(false)
const depositPicker = ref('')
const depositCheck = ref(null)
watch(() => depositCheck.value?.status, (status) => {
  if (status === 'credited') emit('depositCheckCredited')
})
const submittingDepositCheck = ref(false)
const depositCheckError = ref('')
const addressText = ref(drafts.payout ?? (!live && route.value.id === 'change' ? state.address : ''))
const addressError = ref('')
const payoutInput = ref(null)
const payoutTouched = ref(false)
const payoutNetwork = computed(() => live ? remote.data.value?.network || 'BEP20' : 'BEP20')
const trcPayout = computed(() => payoutNetwork.value === 'TRC20')
const validPayoutAddress = computed(() => trcPayout.value
  ? /^T[1-9A-HJ-NP-Za-km-z]{33}$/.test(addressText.value)
  : /^0x[a-fA-F0-9]{40}$/.test(addressText.value))
const payoutFormatError = computed(() => payoutTouched.value && addressText.value && !validPayoutAddress.value
  ? (trcPayout.value ? l('请输入有效的 TRC20 地址', 'Enter a valid TRC20 address')
    : l('请输入有效的 BEP20 地址', 'Enter a valid BEP20 address')) : '')
watch(addressText, () => { addressError.value = '' })
const amount = computed(() => moneyCents(drafts.withdrawal))
const error = ref('')
const confirmation = ref(null)
const direction = ref('all')
const page = ref(1)
const ledgerRange = ref({ key: 'all', from: '', to: '' })
const ledgerRangeOpen = ref(false)
const ledgerQueryKey = () => [direction.value, page.value, ledgerRange.value.from, ledgerRange.value.to].join(':')
const paymentRecordStatus = ref('')
const orderNumber = ref('')
const paymentRecordRange = ref({ key: 'all', from: '', to: '' })
const paymentRecordRangeOpen = ref(false)
const paymentRecordsKey = () => [paymentRecordStatus.value, page.value, paymentRecordRange.value.from, paymentRecordRange.value.to, orderNumber.value].join(':')
const isWithdrawalRecords = computed(() => route.value.name === 'withdrawal-records')
const isPaymentRecords = computed(() => isWithdrawalRecords.value || route.value.name === 'deposit-records')
const submitting = ref(false)
const identity = requestIdentity()
const remote = useRemote(() => route.value.name + ':' + (isPaymentRecords.value ? paymentRecordsKey() : ledgerQueryKey()), async () => {
  if (route.value.name === 'deposit') return api('deposits/methods')
  if (isPaymentRecords.value) {
    const queryKey = paymentRecordsKey()
    const { from, to } = paymentRecordRange.value
    const endpoint = isWithdrawalRecords.value ? 'withdrawals/records' : 'deposits/records'
    const { data, meta } = await api(endpoint, { envelope: true, query: {
      page: page.value, status: paymentRecordStatus.value, date_from: from, date_to: to, order_no: orderNumber.value,
    } })
    return { records: data, meta, queryKey }
  }
  if (route.value.name === 'withdraw') {
    const result = await api('withdrawals/settings')
    server.balance = result.balance_cents
    return result
  }
  if (route.value.name === 'ledger') {
    const queryKey = ledgerQueryKey()
    const filter = direction.value
    const requestedPage = page.value
    const { key, from, to } = ledgerRange.value
    const { data, meta } = await api('wallet/entries', { envelope: true, query: {
      direction: filter === 'outgo' ? 'expense' : filter, page: requestedPage, per_page: 25, from, to,
      include_entry: key === 'all' && filter === 'all' && requestedPage === 1 ? route.value.id : undefined,
    } })
    return { records: data.map(walletEntry), meta, queryKey }
  }
  return api('payout-address')
})
const networkNames = { TRC20: 'TRON', BEP20: 'BNB Chain' }
const networkIcons = { TRC20: 'network-tron', BEP20: 'network-bsc' }
const payoutChainName = computed(() => trcPayout.value ? 'TRON' : 'BNB Smart Chain')
const payoutNetworkReady = computed(() => !live || (remote.data.value?.network && !remote.busy.value && !remote.error.value))
const depositMethods = computed(() => route.value.name === 'deposit' && Array.isArray(remote.data.value) ? remote.data.value : [])
const networks = computed(() => Object.keys(networkNames).filter((chain) =>
  !live || depositMethods.value.some((method) => method.network === chain && method.token === depositToken)))
const selection = () => route.value.name === 'deposit' && networks.value.includes(network.value) ? network.value : null
const selectParams = (choice) => ({ token: depositToken, network: choice })
const remoteAddress = useRemote(selection, async (choice) => {
  const result = await getDepositAddress(depositToken, choice)
  return { choice, address: result.address }
})
const remoteConfirming = useRemote(selection, async (choice) => {
  const result = await api('deposits/status', { query: selectParams(choice) })
  return { choice, pending: result.confirming.length > 0 }
})
const address = computed(() => live ? (remoteAddress.data.value?.choice === selection() ? remoteAddress.data.value.address : '') :
  network.value ? 'LOCAL-TEST-' + depositToken + '-' + network.value + '-RENT2026' : '')
const pending = computed(() => live ? remoteConfirming.data.value?.choice === selection() && remoteConfirming.data.value?.pending : localPending.value)
const checkingDeposit = computed(() => submittingDepositCheck.value || ['checking', 'chain_pending'].includes(depositCheck.value?.status))
const depositCheckMessage = computed(() => {
  if (depositCheckError.value) return depositCheckError.value
  if (depositCheck.value?.status === 'timed_out') {
    return l('暂未查询到到账记录，请核对转账网络和地址。', 'No deposit found yet. Check the transfer network and address.')
  }
  if (depositCheck.value?.status === 'chain_pending') {
    return l('已查到转账，等待链上确认。到账后余额将自动更新。', 'Transfer detected. Your balance will update after network confirmation.')
  }
  return ''
})
const paymentPassword = ref('')
const paymentPasswordOpen = ref(false)
const paymentPasswordInput = ref(null)
const withdrawalRetrySeconds = ref(0)
let withdrawalRetryTimer
const paymentSetup = reactive({ current: '', password: '', confirm: '' })
const payout = computed(() => live ? remote.data.value?.address || '' : state.address)
const settings = computed(() => {
  if (!live) return { ...withdrawal, enabled: true }
  const data = remote.data.value
  return data ? { minimum: data.minimum_cents, fee: data.fee_cents, enabled: data.enabled, feeType: data.fee_type, feeBps: data.fee_bps, token: data.token, network: data.network, paymentPasswordSet: data.payment_password_set } : null
})
watch([settings, payout], ([loadedSettings, payoutAddress]) => {
  if (route.value.name === 'withdraw' && loadedSettings && !payoutAddress) go('payout-edit', 'withdraw', true)
}, { immediate: true })
const quote = computed(() => {
  if (amount.value === null || !settings.value) return null
  if (!live) return withdrawalQuote(amount.value, settings.value.fee)
  const fee = settings.value.feeType === 'percent' ? Math.round(amount.value * settings.value.feeBps / 10_000) : settings.value.fee
  return { amount: amount.value, fee, total: amount.value, received: Math.max(0, amount.value - fee) }
})
// Match the single-withdrawal limit in the member payments API.
const withdrawalLimitCents = 999_999_999_999
const withdrawalMaximum = computed(() => settings.value
  ? Math.max(0, Math.min(withdrawalLimitCents, balance.value - (live ? 0 : settings.value.fee))) : 0)
const ledgerResponse = computed(() => {
  const result = remote.data.value
  return result?.queryKey === ledgerQueryKey() ? result : null
})
const ledgerDemoRange = computed(() => {
  const { from, to } = ledgerRange.value
  return state.ledger.filter((item) => {
    const day = singaporeDate(new Date(item.time))
    return (!from || day >= from) && (!to || day <= to)
  })
})
const items = computed(() => live ? ledgerResponse.value?.records ?? [] : ledgerDemoRange.value
  .filter((item) => direction.value === 'all' || (direction.value === 'income' ? item.amount > 0 : item.amount < 0)))
const ledgerSummary = computed(() => live ? ledgerResponse.value?.meta?.summary ?? null : ledgerDemoRange.value
  .reduce((totals, item) => {
    totals.income_cents += Math.max(item.amount, 0)
    totals.expense_cents += Math.max(-item.amount, 0)
    return totals
  }, { income_cents: 0, expense_cents: 0 }))
const ledgerGroups = computed(() => {
  const groups = new Map()
  for (const item of [...items.value].sort((a, b) => b.time - a.time)) {
    const day = singaporeDate(new Date(item.time))
    if (!groups.has(day)) groups.set(day, { day, entries: [], net: 0 })
    const group = groups.get(day)
    group.entries.push(item)
    group.net += item.amount
  }
  const totals = ledgerResponse.value?.meta?.days
  return [...groups.values()].map(({ day, entries, net }) => ({
    day, entries, count: totals?.[day]?.count ?? entries.length, net: totals?.[day]?.net_cents ?? net,
  }))
})
const ledgerTime = computed(() => new Intl.DateTimeFormat(demo.locale.value, {
  timeZone: 'Asia/Singapore', hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
}))
function ledgerDayLabel(day) {
  const today = singaporeDate(new Date(demo.clock.value))
  const previous = new Date(Date.parse(today + 'T00:00:00Z') - 86_400_000).toISOString().slice(0, 10)
  const date = new Intl.DateTimeFormat(demo.locale.value, {
    timeZone: 'UTC', month: 'short', day: 'numeric', year: day.slice(0, 4) === today.slice(0, 4) ? undefined : 'numeric',
  }).format(new Date(day + 'T00:00:00Z'))
  if (day === today) return l('今天', 'Today') + ' · ' + date
  if (day === previous) return l('昨天', 'Yesterday') + ' · ' + date
  return date
}
const ledgerRangeLabel = computed(() => {
  const { key, from, to } = ledgerRange.value
  const labels = { all: '', today: l('今天', 'Today'), yesterday: l('昨天', 'Yesterday'), 7: l('近 7 天', 'Last 7 days'), 30: l('近 30 天', 'Last 30 days'), month: l('本月', 'This month') }
  return key === 'custom' ? [from.slice(5), to.slice(5)].filter((date, index, all) => all.indexOf(date) === index).join('–') : labels[key]
})
const paymentRecordsResponse = computed(() => remote.data.value?.queryKey === paymentRecordsKey() ? remote.data.value : null)
const demoPaymentRecords = computed(() => {
  const records = isWithdrawalRecords.value
    ? state.ledger.filter((item) => item.type === 'withdraw').map((item) => ({
      id: item.id, order_no: item.order_no, status: item.status === 'paid' ? 'completed' : item.status ?? 'processing',
      token: 'USDT', network: 'BEP20', created_at: item.time, total_debit_cents: -item.amount,
      fee_cents: item.fee ?? 0, amount_cents: -item.amount - (item.fee ?? 0), refunded: item.status === 'failed',
    }))
    : [
      ...state.pendingDeposits.map((item) => ({ ...item, status: 'confirming', detected_at: item.due - 6000 })),
      ...state.ledger.filter((item) => item.type === 'deposit').map((item) => ({ ...item, status: 'credited', amount_cents: item.amount, detected_at: item.time })),
    ]
  const { from, to } = paymentRecordRange.value
  return records.filter((record) => {
    if (orderNumber.value && record.order_no !== orderNumber.value) return false
    if (!from && !to) return true
    const day = singaporeDate(new Date(record.detected_at ?? record.created_at))
    return day >= from && day <= to
  }).sort((a, b) => (b.detected_at ?? b.created_at) - (a.detected_at ?? a.created_at))
})
const paymentHistory = computed(() => live ? paymentRecordsResponse.value?.records ?? [] : demoPaymentRecords.value
  .filter((record) => !paymentRecordStatus.value || paymentRecordStatus.value === record.status))
const completedStatus = computed(() => isWithdrawalRecords.value ? 'completed' : 'credited')
const pendingStatus = computed(() => isWithdrawalRecords.value ? 'processing' : 'confirming')
const paymentSummary = computed(() => {
  if (live) {
    const meta = paymentRecordsResponse.value?.meta
    if (!meta) return null
    return isWithdrawalRecords.value ? { completed: meta.completed_cents, pending: meta.processing_cents }
      : { completed: meta.credited_cents, pending: meta.confirming_cents }
  }
  return demoPaymentRecords.value.reduce((totals, record) => {
    if (record.status === completedStatus.value) totals.completed += record.amount_cents
    if (record.status === pendingStatus.value) totals.pending += record.amount_cents ?? record.amount ?? 0
    return totals
  }, { completed: 0, pending: 0 })
})
const depositStatuses = { confirming: ['确认中', 'Confirming'], credited: ['已到账', 'Credited'], below_precision: ['未入账', 'Not credited'] }
const withdrawalStatuses = { processing: ['处理中', 'Processing'], completed: ['已到账', 'Paid'], failed: ['失败', 'Failed'] }
const paymentStatusLabels = computed(() => isWithdrawalRecords.value ? withdrawalStatuses : depositStatuses)
const paymentStatusTabs = computed(() => [['', ['全部', 'All']], ...Object.entries(paymentStatusLabels.value)])
const paymentRecordsTitle = computed(() => isWithdrawalRecords.value ? l('提现记录', 'Withdrawal history') : l('充值记录', 'Deposit history'))
const paymentRangeLabel = computed(() => ({
  all: '', today: l('今天', 'Today'), 7: l('近 7 天', 'Last 7 days'), 30: l('近 30 天', 'Last 30 days'),
  month: l('本月', 'This month'), last: l('上月', 'Last month'),
})[paymentRecordRange.value.key])

function paymentRecordAmount(record) {
  if (isWithdrawalRecords.value) return money(record.amount_cents) + ' USDT'
  if (record.amount_cents != null) return '+' + money(record.amount_cents)
  if (!record.transfer_amount) return record.amount != null ? '+' + money(record.amount) : '—'
  const fraction = record.transfer_amount.split('.')[1] ?? ''
  return fraction.length > 2 ? '+$' + record.transfer_amount : '+' + money(Math.round(Number(record.transfer_amount) * 100))
}

function changePaymentRecordsPage(value) {
  page.value = value
  window.scrollTo(0, 0)
}

function searchPaymentRecords(number) {
  orderNumber.value = number
  paymentRecordStatus.value = ''
  applyPaymentRange({ key: 'all', from: '', to: '' })
}

function applyPaymentRange(range) {
  paymentRecordRange.value = range
  paymentRecordRangeOpen.value = false
  changePaymentRecordsPage(1)
}
const types = {
  deposit: ['充值', 'Deposit'], withdraw: ['提现', 'Withdrawal'], refund: ['提现退款', 'Withdrawal refund'],
  shop_purchase: ['商城购买', 'Shop purchase'], shop_pickup: ['账号提货费', 'Account pickup fee'], archived: ['历史业务', 'Archived entry'],
  rentalIncome: ['出租租金', 'Rent credited'], teamReward: ['团队返佣', 'Team commission'],
  eventReward: ['活动奖励', 'Event reward'], rankReward: ['代理争霸奖金', 'Ranking prize'], eggReward: ['砸金蛋奖励', 'Golden egg reward'],
}
const statuses = { processing: ['处理中', 'Processing'], paid: ['已到账', 'Paid'], failed: ['失败', 'Failed'] }
const statusTone = { processing: 'pending', paid: 'positive', failed: 'danger' }
const ledgerIcons = {
  deposit: 'deposit', withdraw: 'withdraw', refund: 'wallet', shop_purchase: 'gift', shop_pickup: 'wallet', archived: 'book',
  rentalIncome: 'wallet', teamReward: 'users',
  eventReward: 'gift', rankReward: 'trophy', eggReward: 'egg',
}
function walletEntry(row) {
  const translations = { withdrawal: 'withdraw', withdrawal_refund: 'refund', investment_purchase: 'archived', rental: 'rentalIncome', investment: 'archived', commission: 'teamReward' }
  const activities = { golden_egg: 'eggReward', agent_contest: 'rankReward', invite_task: 'eventReward' }
  return { id: String(row.id), type: row.type === 'activity_reward' ? activities[row.activity_kind] ?? 'eventReward' : translations[row.type] ?? row.type,
    amount: row.amount_cents, time: Date.parse(row.created_at), status: row.status === 'posted' ? '' : row.status === 'completed' ? 'paid' : row.status }
}
const amountError = computed(() => {
  if (!drafts.withdrawal || !settings.value) return ''
  if (amount.value === null) return l('请输入最多两位小数的金额', 'Enter an amount with at most two decimals')
  if (amount.value < settings.value.minimum) return l('低于最低提现金额', 'Below the minimum withdrawal')
  if (amount.value > withdrawalLimitCents) return l('超出单笔提现上限', 'Above the single-withdrawal limit')
  if ((quote.value?.total ?? amount.value) > balance.value) return l('可用余额不足', 'Insufficient available balance')
  if (live && quote.value?.received === 0) return l('申请金额必须大于手续费', 'The withdrawal amount must exceed the fee')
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

function chooseDepositOption(value) {
  if (depositPicker.value === 'network') network.value = value
  depositPicker.value = ''
}

function copyDepositAddress() {
  if (address.value) copyText(address.value, l('地址已复制', 'Address copied'))
}

async function saveAddress() {
  if (submitting.value || !payoutNetworkReady.value || !validPayoutAddress.value) return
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

async function setPaymentPassword() {
  if (submitting.value) return
  submitting.value = true
  error.value = ''
  try {
    await api('me/payment-password', { method: 'PUT', body: {
      current_password: paymentSetup.current, payment_password: paymentSetup.password,
      payment_password_confirmation: paymentSetup.confirm,
    } })
    Object.assign(paymentSetup, { current: '', password: '', confirm: '' })
    remote.reload()
  } catch (failure) { error.value = failure.message }
  finally { submitting.value = false }
}

async function previewWithdrawal() {
  if (submitting.value || !payout.value || !quote.value || amountError.value || !settings.value?.enabled) return
  error.value = ''
  if (live) {
    submitting.value = true
    try {
      const result = await api('withdrawals/quote', { method: 'POST', body: { amount_cents: amount.value } })
      server.balance = result.balance_cents
      confirmation.value = { address: result.address, fee: result.fee_cents, canSubmit: result.can_submit, received: result.received_amount_cents, network: result.network, token: result.token }
      identity.reset()
    } catch (failure) { error.value = failure.message }
    finally { submitting.value = false }
    return
  }
  confirmation.value = { address: state.address, fee: withdrawal.fee }
}

function fillWithdrawalMaximum() {
  if (!settings.value?.enabled || withdrawalMaximum.value <= 0 || submitting.value) return
  drafts.withdrawal = (withdrawalMaximum.value / 100).toFixed(2)
}

function closeWithdrawalConfirmation() {
  paymentPassword.value = ''
  paymentPasswordOpen.value = false
  confirmation.value = null
}

async function confirmWithdrawal() {
  if (!live) return withdraw()
  if (submitting.value || !confirmation.value?.canSubmit) return
  error.value = ''
  paymentPasswordOpen.value = true
  trackWithdrawalRetry()
  await nextTick()
  paymentPasswordInput.value?.focus()
}

function trackWithdrawalRetry() {
  clearInterval(withdrawalRetryTimer)
  withdrawalRetrySeconds.value = getApiRetryAfter('withdrawals', 'POST')
  if (!withdrawalRetrySeconds.value) return
  withdrawalRetryTimer = setInterval(() => {
    withdrawalRetrySeconds.value = getApiRetryAfter('withdrawals', 'POST')
    if (!withdrawalRetrySeconds.value) {
      clearInterval(withdrawalRetryTimer)
      if (paymentPasswordOpen.value) void nextTick(() => paymentPasswordInput.value?.focus())
    }
  }, 250)
}

function inputPaymentPassword(event) {
  const input = event.target
  const digits = input.value.replace(/[^0-9]/g, '').slice(0, 6)
  input.value = digits
  paymentPassword.value = digits
  if (digits.length === 6 && !submitting.value && !withdrawalRetrySeconds.value) void withdraw()
}

async function withdraw() {
  if (submitting.value || !confirmation.value || !quote.value || (live ? !confirmation.value.canSubmit : amountError.value)) return
  if (live) {
    if (!paymentPasswordOpen.value || !/^[0-9]{6}$/.test(paymentPassword.value)) return
    submitting.value = true
    error.value = ''
    const body = { amount_cents: amount.value, confirmed_address: confirmation.value.address, confirmed_fee_cents: confirmation.value.fee, network: confirmation.value.network, token: confirmation.value.token }
    const requestId = identity.get(body)
    try {
      const entry = await api('withdrawals', { method: 'POST', body: { ...body, payment_password: paymentPassword.value }, requestId })
      server.balance = entry.balance_cents
      identity.reset()
      closeWithdrawalConfirmation()
      drafts.withdrawal = ''
      go('ledger', String(entry.wallet_entry_id), true)
    } catch (failure) {
      if (failure.status === 429) trackWithdrawalRetry()
      else error.value = failure.message
      paymentPassword.value = ''
      if (failure.code === 'withdrawal_quote_changed' && failure.details) {
        paymentPasswordOpen.value = false
        const updated = failure.details
        server.balance = updated.balance_cents
        confirmation.value = { address: updated.address, fee: updated.fee_cents, canSubmit: updated.can_submit, received: updated.received_amount_cents, network: updated.network, token: updated.token }
      }
    } finally { submitting.value = false }
    await nextTick()
    paymentPasswordInput.value?.focus()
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
let focusedLedgerEntry = false
async function focusRecord() {
  if (focusedLedgerEntry || route.value.name !== 'ledger' || !route.value.id) return
  await nextTick()
  const entry = document.getElementById(route.value.id)
  if (focusedLedgerEntry || !entry) return
  focusedLedgerEntry = true
  entry.scrollIntoView({ block: 'nearest' })
}

function changeLedgerPage(value) {
  page.value = value
  window.scrollTo(0, 0)
}

function applyLedgerRange(range) {
  ledgerRange.value = range
  ledgerRangeOpen.value = false
  changeLedgerPage(1)
}
watch(remote.data, focusRecord)
onMounted(() => {
  if (route.value.name === 'deposit') {
    if (live) poll = setInterval(remoteConfirming.reload, 8000)
    refreshDepositCheck()
    checkPoll = setInterval(refreshDepositCheck, 3000)
  }
  if (live && (route.value.name === 'ledger' || isPaymentRecords.value)) poll = setInterval(remote.reload, 12000)
  focusRecord()
})
onUnmounted(() => {
  checkRevision += 1
  clearInterval(poll)
  clearInterval(checkPoll)
  clearInterval(withdrawalRetryTimer)
})
</script>

<template>
  <section class="page-stack" :class="{ 'deposit-page': route.name === 'deposit', 'withdraw-page': route.name === 'withdraw', 'payout-edit-page': route.name === 'payout-edit', 'payout-account-page': route.name === 'payout-account', 'ledger-page': route.name === 'ledger' }">
    <template v-if="route.name === 'deposit'">
      <PageTitle :title="t('deposit')" class="deposit-toolbar">
        <button class="text-button" type="button" @click="go('deposit-records')">{{ l('充值记录', 'Deposit history') }}</button>
      </PageTitle>
      <LoadState v-if="live" :busy="remote.busy.value && !remote.data.value" :error="remote.error.value" @retry="remote.reload" />
      <EmptyState v-if="live && remote.data.value && !networks.length && !remote.busy.value && !remote.error.value"
        :message="l('暂无开放的充值方式', 'No deposit methods are enabled')" :action-label="t('support')" @action="go('support')" />
      <section v-if="networks.length" class="deposit-selection">
        <div class="deposit-step">
          <h2><span aria-hidden="true">1</span>{{ l('选择币种', 'Choose a currency') }}</h2>
          <button class="deposit-choice" type="button" data-deposit-trigger="token"
            aria-haspopup="dialog" :aria-expanded="depositPicker === 'token'" :aria-label="l('选择币种 · USDT', 'Choose a currency · USDT')"
            :disabled="checkingDeposit || (!live && !!pending)" @click="depositPicker = 'token'">
            <span class="deposit-option-mark" aria-hidden="true">₮</span>
            <span class="deposit-option-name"><strong>{{ depositToken }}</strong><small>Tether</small></span>
            <AppIcon name="chevron" class="deposit-choice-chevron" />
          </button>
        </div>
        <div class="deposit-step">
          <h2><span aria-hidden="true">2</span>{{ l('选择网络', 'Choose a network') }}</h2>
          <button class="deposit-choice" type="button" data-deposit-trigger="network"
            aria-haspopup="dialog" :aria-expanded="depositPicker === 'network'" :aria-label="[l('选择网络', 'Choose a network'), network].filter(Boolean).join(' · ')"
            :disabled="checkingDeposit || (!live && !!pending)" @click="depositPicker = 'network'">
            <AppIcon v-if="network" :name="networkIcons[network]" class="deposit-option-mark" />
            <AppIcon v-else name="layers" class="deposit-option-mark deposit-option-placeholder" />
            <span class="deposit-option-name">
              <strong>{{ network || l('请选择', 'Select') }}</strong>
              <small v-if="network">{{ networkNames[network] }}</small>
            </span>
            <AppIcon name="chevron" class="deposit-choice-chevron" />
          </button>
        </div>
      </section>
      <DialogSheet v-if="depositPicker"
        :title="depositPicker === 'token' ? l('选择币种', 'Choose a currency') : l('选择网络', 'Choose a network')" @close="depositPicker = ''">
        <div v-if="depositPicker === 'token'" class="deposit-options">
          <button type="button" class="deposit-choice" :data-deposit-option="depositToken" aria-pressed="true" @click="chooseDepositOption(depositToken)">
            <span class="deposit-option-mark" aria-hidden="true">₮</span>
            <span class="deposit-option-name"><strong>{{ depositToken }}</strong><small>Tether</small></span>
            <AppIcon name="check" class="deposit-option-check" />
          </button>
        </div>
        <div v-else class="deposit-options">
          <button v-for="item in networks" :key="item" type="button" class="deposit-choice"
            :data-deposit-option="item" :aria-pressed="network === item" @click="chooseDepositOption(item)">
            <AppIcon :name="networkIcons[item]" class="deposit-option-mark" />
            <span class="deposit-option-name"><strong>{{ item }}</strong><small>{{ networkNames[item] }}</small></span>
            <AppIcon v-if="network === item" name="check" class="deposit-option-check" />
          </button>
        </div>
      </DialogSheet>
      <LoadState v-if="live" :busy="remoteAddress.busy.value" :error="remoteAddress.error.value" @retry="remoteAddress.reload" />
      <section v-if="networks.length" class="deposit-payment" aria-labelledby="deposit-payment-heading">
        <header class="deposit-payment-header">
          <h2 id="deposit-payment-heading">{{ depositToken }}</h2>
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
            <p class="deposit-address" :class="{ address }" dir="auto">{{ address || l('选择网络后显示', 'Select a network to show the address') }}</p>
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
        <p class="deposit-reminder">{{ l('请转入 USDT，并在转出平台选择相同网络。', 'Send USDT using the same network on the sending platform.') }}</p>
        <p v-if="pending && !checkingDeposit && !depositCheckMessage" class="deposit-confirming" role="status">{{ l('充值确认中', 'Deposit confirming') }}</p>
      </section>
    </template>

    <template v-else-if="isPaymentRecords">
      <div class="ledger-head">
        <PageTitle :title="paymentRecordsTitle" :fallback="isWithdrawalRecords ? 'withdraw' : 'deposit'">
          <button class="ledger-range-trigger" :class="{ 'is-active': paymentRangeLabel }" type="button"
            :aria-label="l('时间筛选', 'Filter by date') + (paymentRangeLabel ? ' · ' + paymentRangeLabel : '')"
            aria-haspopup="dialog" @click="paymentRecordRangeOpen = true">
            <span v-if="paymentRangeLabel" class="ledger-range-label">{{ paymentRangeLabel }}</span>
            <span class="ledger-calendar-icon" aria-hidden="true"></span>
          </button>
        </PageTitle>
        <div class="ledger-filter deposit-record-filter" role="group" :aria-label="l('按状态筛选', 'Filter by status')">
          <button v-for="[status, label] in paymentStatusTabs" :key="status" type="button" :aria-pressed="paymentRecordStatus === status"
            @click="paymentRecordStatus = status; changePaymentRecordsPage(1)">{{ local(label) }}</button>
        </div>
      </div>
      <OrderNumberSearch :model-value="orderNumber" @update:model-value="searchPaymentRecords" />
      <LedgerRangeSheet v-if="paymentRecordRangeOpen" :range="paymentRecordRange" month-presets @close="paymentRecordRangeOpen = false" @apply="applyPaymentRange" />
      <dl v-if="paymentSummary" class="ledger-summary">
        <div><dt>{{ local(paymentStatusLabels[completedStatus]) }}</dt><dd class="is-credit">{{ money(paymentSummary.completed ?? 0) }}</dd></div>
        <div><dt>{{ local(paymentStatusLabels[pendingStatus]) }}</dt><dd>{{ money(paymentSummary.pending ?? 0) }}</dd></div>
      </dl>
      <LoadState v-if="live" :busy="remote.busy.value && !paymentRecordsResponse" :error="remote.error.value" @retry="remote.reload" />
      <EmptyState v-if="!paymentHistory.length && (!live || (paymentRecordsResponse && !remote.busy.value && !remote.error.value))"
        :message="orderNumber ? l('未找到该订单', 'Order not found') : isWithdrawalRecords ? l('暂无提现记录', 'No withdrawals yet') : l('暂无充值记录', 'No deposits yet')"
        :action-label="orderNumber ? l('查看全部记录', 'View all records') : isWithdrawalRecords ? l('去提现', 'Go to withdrawal') : l('去充值', 'Go to deposit')"
        @action="orderNumber ? searchPaymentRecords('') : go(isWithdrawalRecords ? 'withdraw' : 'deposit')" />
      <article v-for="record in paymentHistory" :key="record.id" class="deposit-record" :data-status="record.status">
        <header class="deposit-record-head">
          <span class="deposit-record-icon"><AppIcon :name="isWithdrawalRecords ? 'withdraw' : 'deposit'" /></span>
          <div class="deposit-record-details">
            <h2>{{ t(isWithdrawalRecords ? 'withdraw' : 'deposit') }}</h2>
            <time v-if="record.detected_at || record.created_at">{{ dateTime(new Date(record.detected_at ?? record.created_at)) }}</time>
            <OrderNumber class="small muted" :number="record.order_no" />
            <small v-if="record.token || record.network">{{ [record.token, record.network].filter(Boolean).join(' · ') }}</small>
          </div>
          <div class="deposit-record-value">
            <strong dir="ltr">{{ paymentRecordAmount(record) }}</strong>
            <span class="tag" :data-tone="record.status === completedStatus ? 'positive' : record.status === pendingStatus ? 'pending' : 'danger'">
              {{ local(paymentStatusLabels[record.status] ?? [record.status, record.status]) }}
            </span>
          </div>
        </header>
        <div v-if="isWithdrawalRecords" class="deposit-record-progress">
          <div class="withdrawal-record-totals">
            <span>{{ l('手续费', 'Fee') }} <strong>{{ money(record.fee_cents) }} USD</strong></span>
            <span>{{ l('总扣款', 'Total debit') }} <strong>{{ money(record.total_debit_cents) }} USD</strong></span>
          </div>
          <div v-if="record.status === 'failed'" class="deposit-record-help">
            <span>{{ record.refunded || record.refund_wallet_entry_id ? l('扣款已退回余额。', 'The debit was refunded to your balance.') : l('提现失败，请联系客服。', 'Withdrawal failed. Contact support.') }}</span>
            <button class="text-button" type="button" @click="go('support')">{{ l('联系客服', 'Contact support') }}</button>
          </div>
        </div>
        <div v-if="record.status === 'confirming' && record.required_confirmations" class="deposit-record-progress">
          <div><span>{{ l('区块确认', 'Block confirmations') }}</span><span>{{ record.confirmations }} / {{ record.required_confirmations }}</span></div>
          <progress :value="record.confirmations" :max="record.required_confirmations" :aria-label="l('区块确认', 'Block confirmations')" />
        </div>
        <div v-else-if="record.status === 'below_precision'" class="deposit-record-progress deposit-record-help">
          <span>{{ l('金额低于 0.01 USD，未入账。', 'Below 0.01 USD, so it was not credited.') }}</span>
          <button class="text-button" type="button" @click="go('support')">{{ l('联系客服', 'Contact support') }}</button>
        </div>
      </article>
      <RecordPager v-if="live && paymentRecordsResponse?.meta" :page="page" :total-pages="paymentRecordsResponse.meta.last_page" :busy="remote.busy.value" @change="changePaymentRecordsPage" />
    </template>

    <template v-else-if="route.name === 'withdraw'">
      <PageTitle :title="t('withdraw')" class="deposit-toolbar">
        <button class="text-button" type="button" @click="go('withdrawal-records')">{{ l('提现记录', 'Withdrawal history') }}</button>
      </PageTitle>
      <p v-if="!live" class="withdraw-demo-note"><AppIcon name="info" />{{ l('仅本地测试 · 此操作只更新本地记录。', 'Local testing only. This action updates local records.') }}</p>
      <LoadState v-if="live" :busy="remote.busy.value" :error="remote.error.value" @retry="remote.reload" />
      <p v-if="live && settings && !settings.enabled" class="inline-message">{{ l('提现暂未开放', 'Withdrawals are currently unavailable') }}</p>

      <form v-if="live && settings && !settings.paymentPasswordSet" class="detail-form form-stack" @submit.prevent="setPaymentPassword">
        <h2>{{ l('设置支付密码', 'Set payment password') }}</h2>
        <label>{{ l('当前登录密码', 'Current login password') }}<input v-model="paymentSetup.current" type="password" autocomplete="current-password" required /></label>
        <label>{{ l('六位数字支付密码', 'Six-digit payment password') }}<input v-model="paymentSetup.password" type="password" inputmode="numeric" pattern="[0-9]{6}" autocomplete="new-password" required /></label>
        <label>{{ l('确认支付密码', 'Confirm payment password') }}<input v-model="paymentSetup.confirm" type="password" inputmode="numeric" pattern="[0-9]{6}" autocomplete="new-password" required /></label>
        <p v-if="error" role="alert" class="inline-message danger">{{ error }}</p>
        <button class="button button-primary full" type="submit" :disabled="submitting">{{ l('保存支付密码', 'Save payment password') }}</button>
      </form>
      <form v-else-if="settings && payout" class="withdraw-flow" @submit.prevent="previewWithdrawal">
        <div class="withdraw-section">
          <h2 class="withdraw-label">{{ l('提现至', 'Withdraw to') }}</h2>
          <button class="withdraw-recipient" type="button" :disabled="submitting"
            :aria-label="l('收款账户', 'Payout account') + ' · ' + payoutNetwork + ' · ' + payout" @click="go('payout-account')">
            <span class="payout-network-icon"><AppIcon :name="networkIcons[payoutNetwork]" /></span>
            <span class="withdraw-recipient-details">
              <strong>{{ settings.token || 'USDT' }} <span class="tag">{{ settings.network || 'BEP20' }}</span></strong>
              <bdi class="address" dir="ltr" :title="payout">{{ payout.slice(0, 6) }}…{{ payout.slice(-6) }}</bdi>
            </span>
            <AppIcon name="chevron" class="withdraw-recipient-arrow" />
          </button>
        </div>

        <div class="withdraw-section">
          <label class="withdraw-label" for="withdrawal-amount">{{ l('提现金额', 'Withdrawal amount') }}</label>
          <div class="withdraw-amount-card">
          <div class="withdraw-amount-input">
            <span class="withdraw-amount-symbol" aria-hidden="true">$</span>
            <input
              id="withdrawal-amount"
              v-model="drafts.withdrawal"
              inputmode="decimal"
              autocomplete="off"
              placeholder="0.00"
              :aria-invalid="Boolean(amountError)"
              :aria-describedby="amountError ? 'withdraw-minimum withdraw-amount-error' : 'withdraw-minimum'"
              :disabled="submitting"
              dir="ltr"
              @input="error = ''"
            />
            <span class="withdraw-amount-unit">{{ settings.token || 'USDT' }}</span>
            <button class="withdraw-max" type="button" :disabled="submitting || !settings.enabled || !withdrawalMaximum"
              @click="fillWithdrawalMaximum">{{ l('全部', 'All') }}</button>
          </div>
          <div class="withdraw-balance-line">
            <p>{{ t('balance') }} <strong>{{ money(balance) }}</strong> USD</p>
            <p v-if="amountError" id="withdraw-amount-error" class="danger" role="alert">{{ amountError }}</p>
          </div>
          <dl class="withdraw-amount-breakdown">
            <div><dt>{{ l('提现金额', 'Withdrawal amount') }}</dt><dd>{{ money(quote?.amount ?? 0) }}</dd></div>
            <div><dt>{{ l('手续费', 'Fee') }}</dt><dd>{{ money(quote?.fee ?? settings.fee) }} USD</dd></div>
            <div class="withdraw-amount-net"><dt>{{ l('实际到账', 'Amount received') }}</dt><dd>{{ money(quote?.received ?? quote?.amount ?? 0) }} <small>{{ settings.token || 'USDT' }}</small></dd></div>
          </dl>
          </div>
          <ul class="withdraw-amount-limits">
            <li id="withdraw-minimum">{{ l('最低提现', 'Minimum withdrawal') }} <strong>{{ money(settings.minimum) }}</strong> USDT</li>
            <li>{{ l('单笔手续费', 'Fee per withdrawal') }} <strong>{{ money(settings.fee) }}</strong> USD</li>
          </ul>
        </div>

        <p v-if="!confirmation && error" class="inline-message danger" role="alert">{{ error }}</p>
        <div class="withdraw-footer">
          <button class="button button-primary full" type="submit" :disabled="!amount || !!amountError || submitting || !settings.enabled">
            {{ submitting ? l('正在核对…', 'Checking…') : l('下一步', 'Continue') }}
          </button>
        </div>
      </form>

      <DialogSheet v-if="confirmation" class="withdraw-confirmation" :class="{ 'withdraw-password-dialog': paymentPasswordOpen }"
        :title="paymentPasswordOpen ? l('支付密码', 'Payment password') : l('确认提现', 'Confirm withdrawal')"
        :dismissible="!submitting" @close="closeWithdrawalConfirmation">
        <div v-if="paymentPasswordOpen" class="withdraw-password-content">
          <p id="withdraw-password-hint">{{ l('请输入 6 位支付密码，输完后自动提交。', 'Enter your six-digit payment password to submit automatically.') }}</p>
          <div class="withdraw-password-field" dir="ltr">
            <input ref="paymentPasswordInput" :value="paymentPassword" type="password" inputmode="numeric"
              autocomplete="off" :aria-label="l('六位数字支付密码', 'Six-digit payment password')"
              :aria-describedby="withdrawalRetrySeconds ? 'withdraw-password-retry' : 'withdraw-password-hint'"
              :aria-invalid="!!error" :disabled="submitting || !!withdrawalRetrySeconds" @input="inputPaymentPassword" />
            <span v-for="slot in 6" :key="slot" aria-hidden="true"
              :class="{ 'is-next': slot === paymentPassword.length + 1 }">{{ slot <= paymentPassword.length ? '●' : '' }}</span>
          </div>
          <p v-if="submitting" role="status">{{ l('提交中…', 'Submitting…') }}</p>
          <p v-if="withdrawalRetrySeconds" id="withdraw-password-retry" class="inline-message danger">
            {{ l('请在 {seconds} 秒后重试。', 'Try again in {seconds} seconds.', { seconds: withdrawalRetrySeconds }) }}
          </p>
          <p v-if="error" class="inline-message danger" role="alert">{{ error }}</p>
        </div>
        <template v-else>
        <dl class="withdraw-confirmation-receipt">
          <dt>{{ l('实际到账', 'Amount received') }}</dt>
          <dd>{{ money(confirmation.received ?? quote.amount) }} <small>{{ confirmation.token || 'USDT' }}</small></dd>
        </dl>
        <dl class="stats-list withdraw-confirmation-details">
          <div><dt>{{ l('代币与网络', 'Token and network') }}</dt><dd>{{ confirmation.token || 'USDT' }} · {{ confirmation.network || 'BEP20' }}</dd></div>
          <div class="withdraw-confirmation-address"><dt>{{ l('收款地址', 'Payout address') }}</dt><dd class="address">{{ confirmation.address }}</dd></div>
          <div><dt>{{ l('提现金额', 'Withdrawal amount') }}</dt><dd>{{ money(quote.amount) }} USDT</dd></div>
          <div><dt>{{ l('单笔手续费', 'Fee') }}</dt><dd>{{ money(confirmation.fee) }} USD</dd></div>
          <div class="withdraw-confirmation-debit"><dt>{{ l('总扣款', 'Total debit') }}</dt><dd>{{ money(live ? quote.amount : quote.amount + confirmation.fee) }} USD</dd></div>
        </dl>
        <p v-if="error || amountError" class="inline-message danger" role="alert">{{ error || amountError }}</p>
        <button class="button button-primary full" type="button" :disabled="submitting || !confirmation.address || (live ? !confirmation.canSubmit : !!amountError)" @click="confirmWithdrawal">
          {{ l('确认提现', 'Confirm withdrawal') }}
        </button>
        </template>
      </DialogSheet>
    </template>

    <template v-else-if="route.name === 'payout-account'">
      <PageTitle :title="l('收款账户', 'Payout account')" fallback="profile" />
      <LoadState v-if="live" :busy="remote.busy.value" :error="remote.error.value" @retry="remote.reload" />
      <template v-if="payout">
        <section class="payout-account-card" aria-labelledby="payout-account-network">
          <header class="payout-account-network">
            <span class="payout-network-icon"><AppIcon name="network-bsc" /></span>
            <div>
              <h2 id="payout-account-network">{{ payoutNetwork }}</h2>
              <p>{{ payoutChainName }}</p>
            </div>
            <span class="payout-bound-badge"><AppIcon name="check" />{{ l('已绑定', 'Linked') }}</span>
          </header>
          <p class="payout-account-label">{{ l('收款地址', 'Payout address') }}</p>
          <div class="payout-account-address-row">
            <bdi class="payout-account-address" dir="ltr"><strong>{{ payout.slice(0, 6) }}</strong>{{ payout.slice(6, -6) }}<strong>{{ payout.slice(-6) }}</strong></bdi>
            <button type="button" class="payout-account-copy" :aria-label="l('复制地址', 'Copy address')"
              @click="copyText(payout, l('地址已复制', 'Address copied'))">
              <AppIcon name="copy-address" />
            </button>
          </div>
        </section>
        <p class="payout-account-note"><AppIcon name="info" />{{ l('提现将转入此地址，请确认地址正确。', 'Withdrawals go to this address. Check that it is correct.') }}</p>
        <button class="button button-secondary full payout-account-edit" type="button" :disabled="live && remote.busy.value"
          @click="drafts.payout = payout; go('payout-edit', 'change')">
          <AppIcon name="avatar-edit" />{{ l('修改收款地址', 'Edit payout address') }}
        </button>
      </template>
      <EmptyState v-else-if="!live || (remote.data.value && !remote.busy.value && !remote.error.value)"
        :message="l('尚未绑定收款地址', 'No payout address has been saved')" :action-label="l('添加收款账户', 'Add payout account')"
        @action="drafts.payout = ''; go('payout-edit')" />
    </template>
    <template v-else-if="route.name === 'payout-edit'">
      <PageTitle :title="route.id === 'change' ? l('修改收款地址', 'Edit payout address') : l('添加收款账户', 'Add payout account')" :fallback="route.id === 'withdraw' ? 'profile' : 'payout-account'" />
      <LoadState v-if="live && !payoutNetworkReady" :busy="remote.busy.value" :error="remote.error.value" @retry="remote.reload" />
      <form v-if="payoutNetworkReady" class="payout-edit-form" @submit.prevent="saveAddress">
        <section class="payout-network-card" aria-labelledby="payout-network-name">
          <span class="payout-network-icon"><AppIcon :name="networkIcons[payoutNetwork]" /></span>
          <div><h2 id="payout-network-name">{{ payoutNetwork }}</h2><p>{{ payoutChainName }}</p></div>
          <span class="payout-network-badge">{{ l('收款网络', 'Payout network') }}</span>
        </section>

        <div class="payout-address-field">
          <div class="payout-field-heading">
            <label for="payout-address">{{ trcPayout ? l('TRC20 收款地址', 'TRC20 payout address') : l('BEP20 收款地址', 'BEP20 payout address') }}</label>
            <button v-if="!trcPayout" type="button" class="payout-address-help" @click="drafts.payout = addressText; go('payout-guide')">
              <AppIcon name="info" />{{ l('如何获得地址', 'Find my address') }}
            </button>
          </div>
          <div class="payout-input-row">
            <input id="payout-address" ref="payoutInput" v-model.trim="addressText" dir="ltr" autocomplete="off" autocapitalize="none" spellcheck="false"
              :placeholder="trcPayout ? l('请输入或粘贴 T 开头的地址', 'Enter or paste an address starting with T') : l('请输入或粘贴 0x 开头的地址', 'Enter or paste an address starting with 0x')"
              :aria-invalid="Boolean(payoutFormatError)" :aria-describedby="payoutFormatError || addressError ? 'payout-address-format payout-address-error' : 'payout-address-format'"
              :disabled="submitting" required @blur="payoutTouched = true" />
            <button type="button" class="payout-paste" :disabled="submitting" @click="pastePayoutAddress">
              <AppIcon name="copy-address" />{{ l('粘贴', 'Paste') }}
            </button>
          </div>
          <p id="payout-address-format">{{ trcPayout ? l('在钱包选择 TRON（TRC20）收款，复制以 T 开头的地址。', 'Choose TRON (TRC20) in your wallet and copy the receiving address that starts with T.') : l('以 0x 开头，共 42 位字符', 'Starts with 0x and contains 42 characters') }}</p>
          <p v-if="payoutFormatError || addressError" id="payout-address-error" role="alert">{{ addressError || payoutFormatError }}</p>
        </div>

        <aside class="payout-address-warning">
          <h2><AppIcon name="info" />{{ l('请仔细核对', 'Double-check your address') }}</h2>
          <ul>
            <li>{{ l('仅支持', 'Use only the') }} <strong>{{ payoutNetwork }}（{{ payoutChainName }}）</strong>{{ l('网络地址。', ' network.') }}</li>
            <li>{{ l('地址填写错误可能导致资产无法找回。', 'Funds sent to an incorrect address may be unrecoverable.') }}</li>
          </ul>
        </aside>

        <button class="button button-primary full payout-save" type="submit" :disabled="!validPayoutAddress || submitting">
          {{ submitting ? l('保存中…', 'Saving…') : l('保存', 'Save') }}
        </button>
      </form>
    </template>

    <template v-else>
      <div class="ledger-head">
        <PageTitle :title="l('资金明细', 'Balance history')" fallback="profile">
          <button class="ledger-range-trigger" type="button" :class="{ 'is-active': ledgerRangeLabel }"
            :aria-label="l('时间筛选', 'Filter by date') + (ledgerRangeLabel ? ' · ' + ledgerRangeLabel : '')"
            aria-haspopup="dialog" @click="ledgerRangeOpen = true">
            <span v-if="ledgerRangeLabel" class="ledger-range-label">{{ ledgerRangeLabel }}</span>
            <span class="ledger-calendar-icon" aria-hidden="true"></span>
          </button>
        </PageTitle>
        <div class="ledger-filter" role="group" :aria-label="l('按收支筛选', 'Filter transactions')">
          <button v-for="[id, zh, en] in [['all', '全部', 'All'], ['income', '收入', 'Income'], ['outgo', '支出', 'Outgo']]" :key="id"
            type="button" :aria-pressed="direction === id" @click="direction = id; changeLedgerPage(1)">{{ l(zh, en) }}</button>
        </div>
      </div>
      <LedgerRangeSheet v-if="ledgerRangeOpen" :range="ledgerRange" @close="ledgerRangeOpen = false" @apply="applyLedgerRange" />
      <dl v-if="ledgerSummary" class="ledger-summary">
        <div>
          <dt>{{ l('收入合计', 'Total income') }}</dt>
          <dd class="is-credit" dir="ltr">{{ ledgerSummary.income_cents ? '+' : '' }}{{ money(ledgerSummary.income_cents) }} <small>USD</small></dd>
        </div>
        <div>
          <dt>{{ l('支出合计', 'Total expenses') }}</dt>
          <dd dir="ltr">{{ ledgerSummary.expense_cents ? '−' : '' }}{{ money(ledgerSummary.expense_cents) }} <small>USD</small></dd>
        </div>
      </dl>
      <LoadState v-if="live" :busy="remote.busy.value && !ledgerResponse" :error="remote.error.value" @retry="remote.reload" />
      <EmptyState v-if="!items.length && (!live || (ledgerResponse && !remote.busy.value && !remote.error.value))"
        :message="l('暂无资金记录', 'No balance records')"
        :action-label="direction === 'all' ? l('返回个人中心', 'Back to profile') : l('查看全部记录', 'View all records')"
        @action="direction === 'all' ? go('profile') : (direction = 'all', page = 1)" />
      <section v-for="group in ledgerGroups" :key="group.day" class="ledger-day">
        <header class="ledger-day-heading">
          <h2>{{ ledgerDayLabel(group.day) }}</h2>
          <span>{{ group.count }} {{ l('笔', 'transactions') }} · <bdi>{{ group.net > 0 ? '+' : group.net < 0 ? '−' : '' }}{{ money(Math.abs(group.net)) }}</bdi></span>
        </header>
        <ul class="ledger-list">
        <li v-for="item in group.entries" :id="item.id" :key="item.id" class="ledger-entry" :class="{ 'is-focused': item.id === route.id }">
          <span class="ledger-icon" :data-kind="ledgerIcons[item.type] ?? 'wallet'"><AppIcon :name="ledgerIcons[item.type] ?? 'wallet'" /></span>
          <div class="ledger-entry-copy">
            <h3>{{ local(types[item.type] ?? [item.type, item.type]) }}</h3>
            <time>{{ ledgerTime.format(item.time) }}</time>
          </div>
          <div class="ledger-entry-value">
            <strong class="ledger-amount" :class="{ 'is-credit': item.amount > 0 }" dir="ltr">
              {{ item.amount > 0 ? '+' : item.amount < 0 ? '−' : '' }}{{ money(Math.abs(item.amount)) }} <small>USD</small>
            </strong>
            <span v-if="statuses[item.status]" class="tag" :data-tone="statusTone[item.status]">{{ local(statuses[item.status]) }}</span>
          </div>
          <div v-if="!live && item.status === 'processing'" class="action-row ledger-demo-actions">
            <button type="button" class="text-button" @click="settleWithdrawal(item, true)">{{ l('测试转账成功', 'Mark test payout successful') }}</button>
            <button type="button" class="text-button" @click="settleWithdrawal(item, false)">{{ l('测试失败退款', 'Refund test payout') }}</button>
          </div>
        </li>
        </ul>
      </section>
      <RecordPager v-if="live && ledgerResponse?.meta" :page="page" :total-pages="ledgerResponse.meta.last_page" :busy="remote.busy.value" @change="changeLedgerPage" />
    </template>
  </section>
</template>

<style src="./withdrawal.css"></style>
