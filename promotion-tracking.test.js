import assert from 'node:assert/strict'
import test from 'node:test'
import { createPromotionTracker, promotionClickIds } from './src/promotion-tracking.js'

function browser() {
  const scripts = []
  const values = new Map()
  const window = { dataLayer: [{ existing: true }] }
  const document = {
    createElement: (tag) => ({ tag, remove() { this.removed = true } }),
    head: { append: (script) => scripts.push(script) },
  }
  const storage = {
    getItem: (key) => values.get(key) ?? null,
    setItem: (key, value) => values.set(key, value),
  }
  return { window, document, storage, scripts }
}

const event = {
  event_id: 'rental:001',
  event: 'first_rental',
  container_id: 'GTM-ABC',
  channel_id: 12,
  email: 'private@example.test',
  access_token: 'private-token',
}

test('loads one official GTM container and excludes other containers and PII', async () => {
  const page = browser()
  const tracker = createPromotionTracker(page)
  const first = tracker.emit(event)
  const second = tracker.emit({ ...event, container_id: 'GTM-DEF', channel_id: 21 })
  assert.equal(page.scripts.length, 1)
  assert.equal(page.scripts[0].src, 'https://www.googletagmanager.com/gtm.js?id=GTM-ABC')
  assert.deepEqual(page.window.dataLayer[0], { existing: true })
  assert.equal(page.window.dataLayer[1].event, 'gtm.js')
  page.scripts[0].onload()
  assert.deepEqual(await Promise.all([first, second]), [true, false])
  assert.deepEqual(page.window.dataLayer[2], {
    event: 'first_rental', event_id: 'rental:001', container_id: 'GTM-ABC', channel_id: 12,
  })
  assert.equal(page.window.dataLayer.length, 3)
  const nextPage = browser()
  nextPage.storage = page.storage
  const deferred = createPromotionTracker(nextPage).emit({ ...event, container_id: 'GTM-DEF', channel_id: 21 })
  nextPage.scripts[0].onload()
  assert.equal(await deferred, true)
  assert.equal(await tracker.emit({ ...event, container_id: 'GTM-ABC&l=bad' }), false)
  assert.equal(await tracker.emit({ ...event, event: 'purchase' }), false)
  assert.equal(page.scripts.length, 1)
})

test('suppresses repeated event pushes in the same tab and after reload', async () => {
  const page = browser()
  const tracker = createPromotionTracker(page)
  const first = tracker.emit(event)
  const duplicate = tracker.emit(event)
  assert.equal(page.scripts.length, 1)
  page.scripts[0].onload()
  assert.deepEqual(await Promise.all([first, duplicate]), [true, true])
  assert.equal(page.window.dataLayer.length, 3)

  const reloaded = browser()
  reloaded.storage = page.storage
  assert.equal(await createPromotionTracker(reloaded).emit(event), true)
  assert.equal(reloaded.scripts.length, 0)
})

test('script failures remain retryable and a replaced login cannot push events', async () => {
  const page = browser()
  const tracker = createPromotionTracker(page)
  const failed = tracker.emit(event)
  page.scripts[0].onerror()
  assert.equal(await failed, false)

  let current = true
  const noLongerCurrent = tracker.emit(event, () => current)
  current = false
  assert.equal(page.scripts[0].removed, true)
  page.scripts[1].onload()
  assert.equal(await noLongerCurrent, false)
  assert.equal(page.window.dataLayer.length, 2)
  assert.equal(await tracker.emit(event), true)
  assert.equal(page.window.dataLayer.length, 3)
})

test('only forwards bounded Facebook and TikTok landing identifiers', () => {
  assert.deepEqual(promotionClickIds(new URLSearchParams('fbclid=FB3_A-7.2~b&ttclid=tt.123&token=private')), {
    fbclid: 'FB3_A-7.2~b', ttclid: 'tt.123',
  })
  assert.deepEqual(promotionClickIds(new URLSearchParams({ fbclid: 'valid\n', ttclid: 'a'.repeat(301) })), {})
  assert.deepEqual(promotionClickIds(new URLSearchParams('fbclid=bad%2Fid&ttclid=has+space')), {})
})
