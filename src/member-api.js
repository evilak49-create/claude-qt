import { computed, onScopeDispose, reactive, ref, shallowRef, watch } from 'vue'
import { apiMessageKeys, languageKeys } from './language-keys.js'

const search = new URLSearchParams(location.search)
const mode = search.get('mode')
export const live = import.meta.env.PROD || mode === 'api' ||
  (mode !== 'demo' && (import.meta.env.VITE_RENTAL_MODE === 'api' || search.has('invite')))
const apiRoot = (import.meta.env.VITE_RENTAL_API_BASE || '/api/v1').replace(/\/$/, '')
const token = ref(live ? sessionStorage.getItem('rental-api-session') : null)
export const signedIn = computed(() => Boolean(token.value))
export const server = reactive({ balance: 0, profile: null, home: null, languagePack: {}, languages: [] })

export function endSession() {
  token.value = null
  sessionStorage.removeItem('rental-deposit-cursor')
  server.profile = null
  server.home = null
  server.balance = 0
}

watch(token, (value) => {
  if (value) sessionStorage.setItem('rental-api-session', value)
  else sessionStorage.removeItem('rental-api-session')
}, { flush: 'sync' })

export async function api(path, { method = 'GET', body, query, requestId, envelope = false } = {}) {
  const session = token.value
  const params = new URLSearchParams(Object.entries(query ?? {}).filter(([, value]) => value !== '' && value != null))
  const headers = { Accept: 'application/json' }
  const multipart = body instanceof FormData
  if (session) headers.Authorization = 'Bearer ' + session
  if (requestId) headers['Idempotency-Key'] = requestId
  if (body && !multipart) headers['Content-Type'] = 'application/json'
  const response = await fetch(apiRoot + '/' + path + (params.size ? '?' + params : ''), {
    method, headers, body: multipart ? body : body ? JSON.stringify(body) : undefined, signal: AbortSignal.timeout(22000),
  })
  const result = await response.json().catch(() => ({}))
  if (!response.ok) {
    if (response.status === 401 && session && token.value === session) endSession()
    const fieldMessage = Object.values(result.errors ?? {}).flat()[0]
    const fallback = fieldMessage ?? result.message ?? ('HTTP ' + response.status)
    const copyKey = apiMessageKeys[fallback] ?? languageKeys[fallback]
    const error = new Error(server.languagePack[copyKey] ?? fallback)
    error.status = response.status
    error.code = result.code
    error.fields = result.errors
    error.details = result.data
    throw error
  }
  if (!Object.hasOwn(result, 'data')) {
    throw new Error(server.languagePack['api.unexpectedResponse'] ?? 'Unexpected API response')
  }
  return envelope ? result : result.data
}

export async function authenticate(kind, values) {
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

export function useRemote(source, load, { initial = null, onError = null } = {}) {
  const data = shallowRef(initial)
  const busy = ref(false)
  const error = ref('')
  let revision = 0
  async function reload() {
    const id = ++revision
    const input = source()
    if (!live || input === null) {
      data.value = initial
      error.value = ''
      busy.value = false
      return
    }
    busy.value = true
    error.value = ''
    try {
      const result = await load(input)
      if (revision === id) data.value = result
    } catch (failure) {
      if (revision !== id) return
      error.value = failure.message
      onError?.(failure)
    } finally {
      if (revision === id) busy.value = false
    }
  }
  watch(source, reload, { immediate: true })
  onScopeDispose(() => { revision += 1 })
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

const textPair = (value) => [value?.text ?? '', value?.text ?? '']
export const liveRental = (project) => ({
  id: String(project.id), name: textPair(project.name), tone: 'violet', iconUrl: assetUrl(project.icon_url),
  cost: project.cost_cents / 100, daily: project.daily_cents / 100, days: project.days, open: project.is_open,
  returnPercent: project.return_percent, terms: project.terms, fields: project.application_fields ?? [],
  tutorialSlug: project.registration_tutorial_slug,
})
export const liveInvestment = (project) => ({
  id: String(project.id), name: textPair(project.name), icon: 'shield', tone: 'blue', iconUrl: assetUrl(project.icon_url),
  price: project.price_cents, daily: project.daily_cents, days: project.days, open: project.is_open,
})
export const liveRentalRecord = (record) => ({
  id: String(record.id), project: String(record.project_id), name: textPair(record.name), status: record.status === 'expired' ? 'ended' : record.status,
  daily: record.daily_cents / 100, days: record.days, time: Date.parse(record.created_at), reason: [record.review_reason, record.review_reason],
  elapsed: record.paid_days, received: record.received_cents, expiresAt: record.expires_at ? Date.parse(record.expires_at) : null,
  iconUrl: assetUrl(record.icon_url),
})
export const liveInvestmentRecord = (record) => ({
  id: String(record.id), project: String(record.project_id), name: textPair(record.name),
  status: record.status === 'active' ? 'earning' : record.status, shares: record.shares, days: record.days,
  elapsed: record.paid_days, received: record.received_cents, time: Date.parse(record.created_at),
  endAt: record.end_at ? Date.parse(record.end_at) : null, iconUrl: assetUrl(record.icon_url),
  reason: record.exception_reason ? [record.exception_reason, record.exception_reason] : null,
})
