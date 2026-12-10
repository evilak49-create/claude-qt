import { computed, nextTick, reactive, ref, shallowRef, watch } from 'vue'
import { initialDemo, member, rank, tiers, withdrawal } from './demo-data.js'
import { copy, rentals } from './demo-home.js'
import { eggReward, singaporeDate, withdrawalQuote } from './business-rules.js'
import { live, server, signedIn } from './member-api.js'
import { languageKeys } from './language-keys.js'

const version = 'rental-frontend-demo-v1'
function restoreDemo() {
  try { return JSON.parse(localStorage.getItem(version)) } catch { return null }
}
const defaults = initialDemo()
const restored = restoreDemo()
const state = reactive({ ...defaults, ...restored, tasks: { ...defaults.tasks, ...restored?.tasks } })
state.shopItems ??= []
const orderAlphabet = '23456789ABCDEFGHJKMNPQRSTUVWXYZ'
const paymentOrderPrefixes = { deposit: 'CZ', withdraw: 'TX', shop_purchase: 'GM' }
const existingOrderNumbers = new Set([...state.rentalRecords, ...state.shopItems, ...state.ledger, ...state.pendingDeposits]
  .flatMap(({ order_no, purchase_order_no }) => [order_no, purchase_order_no]).filter(Boolean))
function newOrderNumber(prefix) {
  const date = singaporeDate().slice(2).replaceAll('-', '')
  let number
  do {
    const shortCode = Array.from(crypto.getRandomValues(new Uint8Array(6)), (value) => orderAlphabet[value % orderAlphabet.length]).join('')
    number = prefix + '-' + date + '-' + shortCode
  } while (existingOrderNumbers.has(number))
  existingOrderNumbers.add(number)
  return number
}
if (!live && ('investmentRecords' in state || 'investment' in state.tasks || state.ledger.some(({ type }) => ['invest', 'investmentIncome'].includes(type)))) {
  delete state.investmentRecords
  delete state.tasks.investment
  state.ledger = state.ledger.filter(({ type }) => !['invest', 'investmentIncome'].includes(type))
  localStorage.setItem(version, JSON.stringify(state))
}
if (!live) {
  const groups = [
    [state.rentalRecords, 'ZL'], [state.shopItems, 'GM'], [state.pendingDeposits, 'CZ'],
    ...Object.entries(paymentOrderPrefixes).map(([type, prefix]) => [state.ledger.filter((row) => row.type === type), prefix]),
  ]
  for (const [records, prefix] of groups) {
    for (const record of records) record.order_no ??= newOrderNumber(prefix)
  }
  localStorage.setItem(version, JSON.stringify(state))
}
watch(state, () => localStorage.setItem(version, JSON.stringify(state)), { flush: 'sync' })

const savedLocale = localStorage.getItem('rental-locale')
const locale = ref(savedLocale && (live || savedLocale === 'en') ? savedLocale : 'zh-CN')
const l = (zh, en, variables) => {
  const key = languageKeys[zh + '\n' + en] ?? languageKeys[zh]
  const text = (live && server.language === locale.value && server.languagePack[key]) ||
    (/^zh(-|$)/i.test(locale.value) ? zh : en)
  return variables ? text.replace(/\{([a-zA-Z]+)\}/g, (match, name) => variables[name] ?? match) : text
}
const local = ([zh, en]) => zh === en ? zh : l(zh, en)
const t = (key) => (key !== 'brand' && live && server.language === locale.value && server.languagePack[key]) || local(copy[key])
const balance = computed(() => live ? server.balance : state.balance)
const authenticated = computed(() => live ? signedIn.value : state.signedIn)
watch(locale, (value) => {
  document.documentElement.lang = value
  document.documentElement.dir = new Intl.Locale(value).maximize().script === 'Arab' ? 'rtl' : 'ltr'
  localStorage.setItem('rental-locale', value)
}, { immediate: true })
watch(() => t('brand'), (title) => { document.title = title }, { immediate: true })

const formatter = new Intl.NumberFormat('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
const dollars = (amount) => '$' + formatter.format(amount)
const money = (cents) => dollars(cents / 100)
const dateTime = (timestamp) => new Intl.DateTimeFormat(locale.value, {
  timeZone: 'Asia/Singapore', dateStyle: 'medium', timeStyle: 'short',
}).format(timestamp)

const routes = new Set('home events shop shop-product shop-orders shop-rent team team-guide profile rent rental-records rental-guide registration-guide terms agents agent-rules egg egg-rules help article payout-guide support about payout-account payout-edit security password payment-password deposit deposit-records withdraw withdrawal-records ledger login register'.split(' '))
const publicRoutes = new Set(['login', 'register', 'support', 'help', 'article', 'payout-guide', 'rental-guide', 'registration-guide', 'terms'])
function currentRoute() {
  const [name, id = ''] = location.hash.slice(2).split('/')
  return { name: routes.has(name) ? name : 'home', id }
}
const route = ref(currentRoute())
const offsets = new Map()
history.scrollRestoration = 'manual'
const pathFor = (name, id) => '#/' + name + (id ? '/' + id : '')

function changeRoute(restore = false) {
  const previous = route.value
  offsets.set(pathFor(previous.name, previous.id), window.scrollY)
  route.value = currentRoute()
  if (!authenticated.value && !publicRoutes.has(route.value.name)) {
    const invite = new URLSearchParams(location.search).get('invite')
    const publicHome = route.value.name === 'home' && !(live && invite)
    if (!publicHome) {
      const name = live && invite ? 'register' : 'login'
      history.replaceState({ rentalDepth: 0 }, '', '#/' + name)
      route.value = { name, id: '' }
    }
  }
  nextTick(() => window.scrollTo(0, restore ? offsets.get(location.hash) ?? 0 : 0))
}

function go(name, id = '', replace = false) {
  const url = pathFor(name, id)
  if (url === location.hash) {
    window.scrollTo(0, 0)
    return
  }
  const depth = history.state?.rentalDepth || 0
  history[replace ? 'replaceState' : 'pushState']({ rentalDepth: replace ? depth : depth + 1 }, '', url)
  changeRoute()
}

function back(fallback = 'home') {
  if (history.state?.rentalDepth) history.back()
  else go(fallback, '', true)
}

window.addEventListener('popstate', () => changeRoute(true))
window.addEventListener('hashchange', () => {
  const incoming = currentRoute()
  if (incoming.name !== route.value.name || incoming.id !== route.value.id) changeRoute(true)
})
if (!authenticated.value) changeRoute()
watch(authenticated, (value) => {
  if (!value && live) {
    resetDrafts()
    go('login', '', true)
  }
})

const notice = ref('')
let noticeTimer
function notify(message) {
  notice.value = message
  clearTimeout(noticeTimer)
  noticeTimer = setTimeout(() => { notice.value = '' }, 3100)
}

const drafts = reactive({ rental: {}, withdrawal: '', payout: null })
const clock = ref(Date.now())
const demoEggChances = computed(() => state.egg.attempts + Number(state.egg.progress === 0)
  + Number(state.egg.dailyUsedOn !== singaporeDate(clock.value)))
const activeRentals = computed(() => state.rentalRecords.filter((record) => record.status === 'active'))
const earnedTypes = new Set(['rentalIncome', 'teamReward', 'eventReward', 'rankReward', 'eggReward'])
const earned = computed(() => state.ledger.filter((record) => earnedTypes.has(record.type)))
const today = computed(() => earned.value.filter((item) => singaporeDate(new Date(item.time)) === singaporeDate(new Date(clock.value))).reduce((sum, item) => sum + item.amount, 0))
const totalEarned = computed(() => 254960 + earned.value.reduce((sum, item) => sum + item.amount, 0))
const key = () => crypto.randomUUID()
const findRental = (id) => rentals.find((item) => item.id === id)

function ledger(type, amount, options = {}) {
  const row = { id: key(), type, amount, time: Date.now(), ...options }
  if (paymentOrderPrefixes[type] && !row.order_no) row.order_no = newOrderNumber(paymentOrderPrefixes[type])
  state.balance += amount
  state.ledger.unshift(row)
  return row
}

function submitRental(project, snapshot, details) {
  if (!project || project.daily !== snapshot.daily || project.days !== snapshot.days) {
    return { error: l('项目条件已更新，请重新确认', 'Project terms changed. Review and confirm again.') }
  }
  const record = { id: key(), order_no: newOrderNumber('ZL'), project: project.id, daily: snapshot.daily, days: snapshot.days, details: { ...details }, status: 'pending', time: Date.now() }
  state.rentalRecords.unshift(record)
  return record
}

function reviewRental(record, approved) {
  if (record.status !== 'pending') return
  record.status = approved ? 'active' : 'rejected'
  if (approved) {
    record.approvedAt = Date.now()
    record.elapsed = 0
  } else record.reason = ['资料需要补充', 'Additional information is required']
}

function buyShop(product, quantity) {
  const total = product.unit_price_cents * quantity
  if (total > state.balance) throw new Error(l('可用余额不足', 'Insufficient balance'))
  const purchased = Date.now()
  const purchaseNumber = newOrderNumber('GM')
  const items = Array.from({ length: quantity }, () => ({ ...product, project_id: product.id, id: key(), status: 'owned',
    order_no: newOrderNumber('GM'), purchase_order_no: purchaseNumber,
    purchased_at: new Date(purchased).toISOString(), action_deadline: new Date(purchased + 30 * 86_400_000).toISOString() }))
  ledger('shop_purchase', -total, { order_no: purchaseNumber })
  state.shopItems.unshift(...items)
  return { order_no: purchaseNumber, item_ids: items.map(({ id }) => id) }
}

function shopOwned(id) {
  const item = state.shopItems.find((entry) => entry.id === id)
  if (item?.status !== 'owned' || Date.parse(item.action_deadline) <= Date.now()) throw new Error(l('该账号当前不可操作', 'This account is unavailable'))
  return item
}

function rentShop(id) {
  const item = shopOwned(id)
  const project = findRental(item.project_id)
  const record = submitRental(project, { daily: item.daily_cents / 100, days: item.days }, {})
  if (record.error) throw new Error(record.error)
  reviewRental(record, true)
  item.status = 'rented'
  item.rental_id = record.id
  return { rental_id: record.id }
}

function pickupShop(id) {
  const item = shopOwned(id)
  if (item.pickup_fee_cents > state.balance) throw new Error(l('可用余额不足', 'Insufficient balance'))
  if (item.pickup_fee_cents) ledger('shop_pickup', -item.pickup_fee_cents)
  item.status = 'awaiting_delivery'
}

function submitWithdrawal(amount, expected) {
  if (state.address !== expected.address || withdrawal.fee !== expected.fee) {
    return { error: l('提现信息已更新，请重新确认', 'Withdrawal details changed. Confirm again.') }
  }
  const quote = withdrawalQuote(amount, withdrawal.fee)
  if (!state.address || amount < withdrawal.minimum || quote.debit > state.balance) {
    return { error: l('当前无法提交提现，请检查地址与余额', 'Check the address and balance before withdrawing') }
  }
  return ledger('withdraw', -quote.debit, { status: 'processing', address: state.address, fee: quote.fee })
}

function settleWithdrawal(record, success) {
  if (record.type !== 'withdraw' || record.status !== 'processing') return
  record.status = success ? 'paid' : 'failed'
  if (!success) ledger('refund', -record.amount)
}

function claimTeam() {
  if (!state.teamReward) return
  const amount = state.teamReward
  state.teamReward = 0
  ledger('teamReward', amount)
  notify(l('返佣已到账 ', 'Commission credited ') + '+' + money(amount))
}

function claimTask(id) {
  const task = state.tasks[id]
  const tier = tiers.find((entry) => entry.id === id).steps[task.step]
  if (!tier || task.count < tier[0]) return
  task.step += 1
  task.count = 0
  ledger('eventReward', tier[1])
  notify(l('奖励已到账 ', 'Reward credited ') + '+' + money(tier[1]))
}

function claimRank() {
  if (state.rankClaimed || clock.value < state.rankEnds || clock.value >= state.rankStartsNext) return
  const amount = rank.pool * rank.shares[rank.entries.findIndex((entry) => entry.me)]
  if (!amount) return
  state.rankClaimed = true
  ledger('rankReward', amount)
  notify(l('奖金已到账 ', 'Prize credited ') + '+' + money(amount))
}

function hitEgg() {
  const egg = state.egg
  const day = singaporeDate()
  const roundFree = egg.progress === 0
  if (!roundFree && egg.dailyUsedOn === day && !egg.attempts) return null
  const amount = eggReward(egg.target, egg.progress, egg.firstPercent)
  const reward = roundFree ? Math.min(amount, egg.target - 1) : amount
  if (!roundFree) {
    if (egg.dailyUsedOn !== day) egg.dailyUsedOn = day
    else egg.attempts -= 1
  }
  egg.progress += reward
  const result = { reward, progress: egg.progress, full: egg.progress >= egg.target }
  if (result.full) {
    ledger('eggReward', egg.target)
    state.egg = { ...egg, attempts: 0, progress: 0, round: egg.round + 1 }
  }
  return result
}

const day = 86400000
function payoutCount(timestamp, now) {
  const first = Date.parse(singaporeDate(new Date(timestamp)) + 'T12:00:00+08:00') + day
  return now < first ? 0 : Math.floor((now - first) / day) + 1
}

function tick() {
  const now = Date.now()
  clock.value = now
  for (const deposit of state.pendingDeposits.filter((row) => row.due <= now)) {
    state.pendingDeposits.splice(state.pendingDeposits.indexOf(deposit), 1)
    ledger('deposit', deposit.amount, { id: deposit.id, order_no: deposit.order_no, token: deposit.token, network: deposit.network })
    if (route.value.name === 'deposit') back()
    notify(l('充值已到账 ', 'Deposit credited ') + '+' + money(deposit.amount))
  }
  for (const record of state.rentalRecords.filter((row) => row.approvedAt && row.status === 'active')) {
    const elapsed = Math.min(record.days, payoutCount(record.approvedAt, now))
    if (elapsed <= record.elapsed) continue
    ledger('rentalIncome', (elapsed - record.elapsed) * Math.round(record.daily * 100))
    record.elapsed = elapsed
    if (elapsed === record.days) record.status = 'ended'
  }
}

function simulateDeposit(amount, token, network) {
  if (state.pendingDeposits.length) return
  state.pendingDeposits.push({ id: key(), order_no: newOrderNumber('CZ'), amount, token, network, due: Date.now() + 6000 })
}

const copyFeedback = shallowRef(null)
let copyFeedbackTimer

async function copyText(value, message, event) {
  const target = event?.currentTarget?.closest('dialog') ?? null
  try {
    await navigator.clipboard.writeText(value)
  } catch {
    message = l('复制失败，请长按文本复制', 'Copy failed. Press and hold the text to copy it.')
  }
  if (target && !target.open) return
  clearTimeout(copyFeedbackTimer)
  copyFeedback.value = { target, message }
  copyFeedbackTimer = setTimeout(() => { copyFeedback.value = null }, 3100)
}

const inviteUrl = computed(() => live ? server.profile?.invite_url ?? '' : location.origin + '/#/login/' + member.invite)
async function passwordDigest(password) {
  const data = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(password))
  return Array.from(new Uint8Array(data), (byte) => byte.toString(16).padStart(2, '0')).join('')
}

function resetDrafts() {
  for (const field of Object.keys(drafts.rental)) delete drafts.rental[field]
  drafts.withdrawal = ''
  drafts.payout = null
}

function signOut() {
  state.signedIn = false
  resetDrafts()
  go('login', '', true)
}

if (!live) {
  setInterval(tick, 1000)
  tick()
} else setInterval(() => { clock.value = Date.now() }, 1000)

export const demo = {
  state, route, go, back, locale, l, local, t, money, dollars, dateTime, notify, notice, drafts, clock, balance, authenticated,
  activeRentals, today, totalEarned, findRental, submitRental, reviewRental, buyShop, rentShop, pickupShop, submitWithdrawal, settleWithdrawal,
  claimTeam, claimTask, claimRank, demoEggChances, hitEgg, simulateDeposit, copyText, copyFeedback, inviteUrl, passwordDigest, signOut,
}
