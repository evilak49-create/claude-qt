import { computed, nextTick, reactive, ref, watch } from 'vue'
import { investments, initialDemo, member, rank, tiers, withdrawal } from './demo-data.js'
import { copy, rentals } from './demo-home.js'
import { eggReward, investmentQuote, singaporeDate, withdrawalQuote } from './business-rules.js'
import { live, server, signedIn } from './member-api.js'
import { languageKeys } from './language-keys.js'

const version = 'rental-frontend-demo-v1'
function restoreDemo() {
  try { return JSON.parse(localStorage.getItem(version)) } catch { return null }
}
const state = reactive({ ...initialDemo(), ...restoreDemo() })
watch(state, () => localStorage.setItem(version, JSON.stringify(state)), { flush: 'sync' })

const savedLocale = localStorage.getItem('rental-locale')
const locale = ref(savedLocale && (live || savedLocale === 'en') ? savedLocale : 'zh-CN')
const l = (zh, en, variables) => {
  const key = languageKeys[zh + '\n' + en] ?? languageKeys[zh]
  const text = (live && server.languagePack[key]) || (locale.value === 'en' ? en : zh)
  return variables ? text.replace(/\{([a-zA-Z]+)\}/g, (match, name) => variables[name] ?? match) : text
}
const local = ([zh, en]) => zh === en ? zh : l(zh, en)
const t = (key) => (live && server.languagePack[key]) || local(copy[key])
const balance = computed(() => live ? server.balance : state.balance)
const authenticated = computed(() => live ? signedIn.value : state.signedIn)
watch(locale, (value) => {
  document.documentElement.lang = value
  localStorage.setItem('rental-locale', value)
}, { immediate: true })
watch(() => t('brand'), (title) => { document.title = title }, { immediate: true })

const formatter = new Intl.NumberFormat('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
const dollars = (amount) => '$' + formatter.format(amount)
const money = (cents) => dollars(cents / 100)
const dateTime = (timestamp) => new Intl.DateTimeFormat(locale.value, {
  timeZone: 'Asia/Singapore', dateStyle: 'medium', timeStyle: 'short',
}).format(timestamp)

const routes = new Set('home events invest team team-guide profile rent rental-records rental-guide registration-guide terms agents agent-rules egg egg-rules help article payout-guide support investment-records about payout-account payout-edit security password deposit deposit-records withdraw withdrawal-records ledger login register'.split(' '))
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
    const publicHome = live && route.value.name === 'home' && !invite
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

const drafts = reactive({ rental: {}, withdrawal: '', payout: null, invest: null })
const clock = ref(Date.now())
const activeRentals = computed(() => state.rentalRecords.filter((record) => record.status === 'active'))
const earnedTypes = new Set(['rentalIncome', 'investmentIncome', 'teamReward', 'eventReward', 'rankReward', 'eggReward'])
const earned = computed(() => state.ledger.filter((record) => earnedTypes.has(record.type)))
const today = computed(() => earned.value.filter((item) => singaporeDate(new Date(item.time)) === singaporeDate(new Date(clock.value))).reduce((sum, item) => sum + item.amount, 0))
const totalEarned = computed(() => 254960 + earned.value.reduce((sum, item) => sum + item.amount, 0))
const key = () => crypto.randomUUID()
const findRental = (id) => rentals.find((item) => item.id === id)
const findInvestment = (id) => investments.find((item) => item.id === id)

function ledger(type, amount, options = {}) {
  const row = { id: key(), type, amount, time: Date.now(), ...options }
  state.balance += amount
  state.ledger.unshift(row)
  return row
}

function submitRental(project, snapshot, details) {
  if (!project || project.daily !== snapshot.daily || project.days !== snapshot.days) {
    return { error: l('项目条件已更新，请重新确认', 'Project terms changed. Review and confirm again.') }
  }
  const record = { id: key(), project: project.id, daily: snapshot.daily, days: snapshot.days, details: { ...details }, status: 'pending', time: Date.now() }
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

function submitInvestment(project, shares, expected) {
  if (!project?.open) return { error: l('暂未开放', 'Not available yet') }
  const quote = investmentQuote(project, shares)
  if (expected.price !== project.price || expected.daily !== project.daily || expected.days !== project.days) {
    return { error: l('项目条件已更新，请重新确认', 'Project terms changed. Review and confirm again.') }
  }
  if (!Number.isInteger(shares) || shares < 1 || shares > 9999) return { error: l('请输入有效份数', 'Enter a valid number of units') }
  if (quote.cost > state.balance) return { error: l('可用余额不足', 'Insufficient balance') }
  const record = { id: key(), project: project.id, shares, daily: quote.daily, price: project.price, days: project.days, elapsed: 0, received: 0, status: 'earning', time: Date.now() }
  ledger('invest', -quote.cost)
  state.investmentRecords.unshift(record)
  return record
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
  if (!egg.attempts) return null
  const reward = eggReward(egg.target, egg.progress, egg.firstPercent)
  egg.attempts -= 1
  egg.progress += reward
  const result = { reward, progress: egg.progress, full: egg.progress >= egg.target }
  if (result.full) {
    ledger('eggReward', egg.target)
    state.egg = { ...egg, attempts: 1, progress: 0, round: egg.round + 1 }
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
    ledger('deposit', deposit.amount, { id: deposit.id, token: deposit.token, network: deposit.network })
    if (route.value.name === 'deposit') back()
    notify(l('充值已到账 ', 'Deposit credited ') + '+' + money(deposit.amount))
  }
  for (const record of state.investmentRecords.filter((row) => row.daily && row.status === 'earning')) {
    const elapsed = Math.min(record.days, payoutCount(record.time, now))
    if (elapsed <= record.elapsed) continue
    const amount = (elapsed - record.elapsed) * record.daily
    record.elapsed = elapsed
    record.received += amount
    if (elapsed === record.days) record.status = 'completed'
    ledger('investmentIncome', amount)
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
  state.pendingDeposits.push({ id: key(), amount, token, network, due: Date.now() + 6000 })
}

async function copyText(value, message, report = notify) {
  try {
    await navigator.clipboard.writeText(value)
    report(message)
  } catch {
    report(l('复制失败，请长按文本复制', 'Copy failed. Press and hold the text to copy it.'))
  }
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
  drafts.invest = null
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
  activeRentals, today, totalEarned, findRental, findInvestment, submitRental, reviewRental, submitInvestment, submitWithdrawal, settleWithdrawal,
  claimTeam, claimTask, claimRank, hitEgg, simulateDeposit, copyText, inviteUrl, passwordDigest, signOut,
}
