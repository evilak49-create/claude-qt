import { computed, inject, onScopeDispose, reactive, ref, shallowRef, watch } from 'vue'
import { apiMessageKeys, languageKeys } from './language-keys.js'
import { matchesDisplayLanguage } from './language-fallback.js'
import { createPromotionTracker, promotionClickIds } from './promotion-tracking.js'
import { createDepositAddressLoader } from './deposit-address.js'
import { createRequestCooldowns } from './request-cooldowns.js'

const search = new URLSearchParams(location.search)
const mode = search.get('mode')
export const live = import.meta.env.PROD || mode === 'api' ||
  (mode !== 'demo' && (import.meta.env.VITE_RENTAL_MODE === 'api' || search.has('invite')))
const apiRoot = (import.meta.env.VITE_RENTAL_API_BASE || '/api/v1').replace(/\/$/, '')
const token = ref(live ? sessionStorage.getItem('rental-api-session') : null)
let requestCooldowns = createRequestCooldowns()
export const signedIn = computed(() => Boolean(token.value))
export const server = reactive({
  balance: 0, profile: null, home: null, language: localStorage.getItem('rental-locale') || 'zh-CN',
  languagePack: {}, languages: [],
})

export function endSession() {
  token.value = null
  sessionStorage.removeItem('rental-deposit-cursor')
  server.profile = null
  server.home = null
  server.balance = 0
}

watch(token, (value) => {
  requestCooldowns = createRequestCooldowns()
  if (value) sessionStorage.setItem('rental-api-session', value)
  else sessionStorage.removeItem('rental-api-session')
}, { flush: 'sync' })

export async function api(path, { method = 'GET', body, query, requestId, envelope = false, anonymous = false } = {}) {
  const session = anonymous ? null : token.value
  const cooldowns = requestCooldowns
  const key = method.toUpperCase() + ' ' + path
  const blocked = cooldowns.failure(key)
  if (blocked) throw blocked
  const params = new URLSearchParams(Object.entries(query ?? {}).filter(([, value]) => value !== '' && value != null))
  const headers = { Accept: 'application/json' }
  const multipart = body instanceof FormData
  if (session) headers.Authorization = 'Bearer ' + session
  if (requestId) headers['Idempotency-Key'] = requestId
  if (body && !multipart) headers['Content-Type'] = 'application/json'
  const response = await fetch(apiRoot + '/' + path + (params.size ? '?' + params : ''), {
    method, headers, credentials: anonymous ? 'omit' : 'same-origin',
    body: multipart ? body : body ? JSON.stringify(body) : undefined, signal: AbortSignal.timeout(22000),
  })
  const result = await response.json().catch(() => ({}))
  if (!response.ok) {
    if (response.status === 401 && session && token.value === session) endSession()
    const fieldMessage = Object.values(result.errors ?? {}).flat()[0]
    const fallback = fieldMessage ?? result.message ?? ('HTTP ' + response.status)
    const copyKey = apiMessageKeys[fallback] ?? languageKeys[fallback]
    const message = server.languagePack[copyKey] ||
      (matchesDisplayLanguage(fallback, server.language) ? fallback :
        server.languagePack['api.unexpectedResponse'] || 'Something went wrong. Please try again.')
    const error = new Error(message)
    error.status = response.status
    error.code = result.code
    error.fields = result.errors
    error.details = result.data
    if (response.status === 429) cooldowns.record(key, response.headers.get('Retry-After'), error)
    throw error
  }
  if (!Object.hasOwn(result, 'data')) {
    throw new Error(server.languagePack['api.unexpectedResponse'] ?? 'Unexpected API response')
  }
  if (path === 'me' && session && token.value === session) void syncPromotionEvents()
  return envelope ? result : result.data
}

export function getApiRetryAfter(path, method = 'GET') {
  return requestCooldowns.failure(method.toUpperCase() + ' ' + path)?.retryAfterSeconds ?? 0
}

const loadDepositAddress = createDepositAddressLoader((currency, network) =>
  api('deposits/address', { method: 'POST', body: { token: currency, network } }))

export function getDepositAddress(currency, network) {
  return loadDepositAddress(token.value, currency, network)
}

const promotionTracking = live ? createPromotionTracker({
  window, document, storage: {
    getItem: (key) => localStorage.getItem(key),
    setItem: (key, value) => localStorage.setItem(key, value),
  },
}) : null
let promotionVisitor
let promotionVisit = Promise.resolve()
let pendingVisitTracking = null
let promotionSyncSession = null
let promotionPoll

async function trackPromotionVisit() {
  const event = pendingVisitTracking
  if (event && await promotionTracking.emit(event) && pendingVisitTracking === event) {
    pendingVisitTracking = null
  }
}

async function syncPromotionEvents() {
  const session = token.value
  if (!promotionTracking || !session || promotionSyncSession === session) return
  promotionSyncSession = session
  const stillCurrent = () => token.value === session
  let outboxChecked = false
  try {
    const events = await api('promotion/events')
    if (!Array.isArray(events) || !stillCurrent()) return
    outboxChecked = true
    const eventIds = []
    for (const event of events) {
      if (!stillCurrent()) return
      if (await promotionTracking.emit(event, stillCurrent)) eventIds.push(event.event_id)
    }
    if (eventIds.length && stillCurrent()) {
      await api('promotion/events/ack', { method: 'POST', body: { event_ids: eventIds } })
    }
  } catch { /* The next poll or reconnect retries pending events. */ }
  finally {
    if (promotionSyncSession === session) promotionSyncSession = null
    if (outboxChecked && stillCurrent()) void trackPromotionVisit()
  }
}

if (live) {
  try {
    promotionVisitor = localStorage.getItem('rental-promotion-visitor') || crypto.randomUUID()
    localStorage.setItem('rental-promotion-visitor', promotionVisitor)
    const channel = search.get('c')
    if (/^[1-9][0-9]{0,8}$/.test(channel || '')) {
      const body = { channel: Number(channel), visitor: promotionVisitor, ...promotionClickIds(search) }
      promotionVisit = api('promotion/visit', { method: 'POST', body })
        .then((result) => {
          pendingVisitTracking = result?.tracking ?? null
          if (pendingVisitTracking) resumePromotionTracking()
        }).catch(() => {})
    }
  } catch { /* Browser storage can be unavailable. */ }

  function resumePromotionTracking() {
    if (token.value) void syncPromotionEvents()
    else void trackPromotionVisit()
  }
  window.addEventListener('online', resumePromotionTracking)
  watch(token, (session) => {
    clearInterval(promotionPoll)
    if (!session) return
    resumePromotionTracking()
    promotionPoll = setInterval(resumePromotionTracking, 15000)
  }, { immediate: true })
}

export async function authenticate(kind, values) {
  if (kind === 'register' && promotionVisitor) {
    await promotionVisit
    values = { ...values, promotion_visitor: promotionVisitor }
  }
  const result = await api('auth/' + kind, { method: 'POST', body: values })
  server.profile = result.member
  server.balance = result.member.balance_cents
  sessionStorage.removeItem('rental-deposit-cursor')
  token.value = result.access_token
}

export async function updateServerBalance(language) {
  const result = await api('home', { query: { language } })
  server.home = result
  server.balance = result.balance_cents
  return result
}

export function assetUrl(url) {
  if (!url) return ''
  if (url.startsWith('/') && !url.startsWith('//')) {
    const origin = apiRoot.startsWith('http') ? new URL(apiRoot).origin : location.origin
    return new URL(url, origin).href
  }
  try {
    const asset = new URL(url)
    if (asset.protocol === 'https:' || asset.origin === location.origin) return asset.href
  } catch { /* Ignore malformed asset URLs. */ }
  return ''
}

export const pageCopyKey = Symbol('pageCopy')

export function useRemote(source, load, { initial = null, onError = null, pageCopy = false } = {}) {
  const data = shallowRef(initial)
  const busy = ref(false)
  const error = ref('')
  const page = live && (pageCopy === true ? inject(pageCopyKey, null) : pageCopy)
  const pageStatus = shallowRef(null)
  const unregister = page && page.register({ status: pageStatus, retry: reload })
  let revision = 0
  async function reload() {
    const id = ++revision
    const input = source()
    const language = page && page.locale()
    if (page && (pageStatus.value?.language !== language || !pageStatus.value.hasData)) {
      pageStatus.value = { language, state: 'loading' }
    }
    if (!live || input === null) {
      data.value = initial
      error.value = ''
      busy.value = false
      if (page) pageStatus.value = { language, state: 'ready', hasData: false }
      return
    }
    busy.value = true
    error.value = ''
    try {
      const result = await load(input)
      if (revision !== id) return
      data.value = result
      if (page) pageStatus.value = { language, state: 'ready', hasData: true }
    } catch (failure) {
      if (revision !== id) return
      error.value = failure.message
      if (page && pageStatus.value.state !== 'ready') pageStatus.value = { language, state: 'error' }
      onError?.(failure)
    } finally {
      if (revision === id) busy.value = false
    }
  }
  watch(page ? [source, page.locale] : source, reload, { immediate: true })
  onScopeDispose(() => {
    revision += 1
    if (unregister) unregister()
  })
  return { data, busy, error, reload }
}

export function requestIdentity() {
  let signature = ''
  let id = null
  return {
    get(values) {
      const next = JSON.stringify(values)
      if (signature !== next || !id) {
        signature = next
        id = crypto.randomUUID()
      }
      return id
    },
    reset() { id = null },
  }
}

const rentalName = ['出租账号', 'Rental account']
const textPair = (value, fallback = ['', '']) =>
  matchesDisplayLanguage(value?.text, server.language) ? [value.text, value.text] : fallback
export const liveRental = (project) => ({
  id: String(project.id), name: textPair(project.name, rentalName), tone: 'violet', iconUrl: assetUrl(project.icon_url),
  cost: project.cost_cents / 100, daily: project.daily_cents / 100, days: project.days, open: project.is_open,
  returnPercent: project.return_percent, terms: project.terms, fields: project.application_fields ?? [],
  tutorialSlug: project.registration_tutorial_slug,
  mailboxApplication: Boolean(project.mailbox_application),
  outlookAuthorization: Boolean(project.outlook_authorization),
  description: project.description,
})
export const liveRentalRecord = (record) => ({
  id: String(record.id), project: String(record.project_id), name: textPair(record.name, rentalName),
  status: record.status === 'active' && record.commission_paused ? 'paused' : (record.status === 'expired' ? 'ended' : record.status),
  order_no: record.order_no,
  daily: record.daily_cents / 100, days: record.days, time: Date.parse(record.created_at),
  reason: textPair({ text: record.review_reason }, record.review_reason
    ? ['请联系客服了解详情', 'Contact support for details'] : [null, null]),
  elapsed: record.paid_days, processed: record.processed_days, received: record.received_cents,
  expiresAt: record.expires_at ? Date.parse(record.expires_at) : null,
  iconUrl: assetUrl(record.icon_url),
})
