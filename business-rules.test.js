import test from 'node:test'
import assert from 'node:assert/strict'
import { moneyCents, investmentQuote, withdrawalQuote, eggReward, singaporeDate } from './src/business-rules.js'
import { createDepositAddressLoader } from './src/deposit-address.js'

test('deposit addresses share pending and recent requests only within the same session and network', async () => {
  let now = 0
  let calls = 0
  const load = createDepositAddressLoader(async (_token, network) => network + '-' + (++calls), () => now)
  const first = load('first-session', 'USDT', 'TRC20')
  assert.equal(load('first-session', 'USDT', 'TRC20'), first)
  assert.equal(await first, 'TRC20-1')
  assert.equal(await load('first-session', 'USDT', 'BEP20'), 'BEP20-2')
  assert.equal(await load('first-session', 'USDT', 'TRC20'), 'TRC20-1')
  now = 60_001
  assert.equal(await load('first-session', 'USDT', 'TRC20'), 'TRC20-3')
  assert.equal(await load('second-session', 'USDT', 'TRC20'), 'TRC20-4')
})

test('deposit address retry waits for the server cooldown and retries other failures', async () => {
  let now = 0
  let calls = 0
  const throttled = Object.assign(new Error('slow down'), { status: 429, retryAfterSeconds: 4 })
  const load = createDepositAddressLoader(async () => {
    if (++calls === 1) throw throttled
    if (calls === 2) throw new Error('temporary 503')
    return 'address'
  }, () => now)
  await assert.rejects(load('member', 'USDT', 'BEP20'), { status: 429 })
  await assert.rejects(load('member', 'USDT', 'BEP20'), { status: 429 })
  assert.equal(calls, 1)
  now = 4000
  await assert.rejects(load('member', 'USDT', 'BEP20'), /temporary 503/)
  assert.equal(await load('member', 'USDT', 'BEP20'), 'address')
})

test('financial previews use integer cents and reject malformed input', () => {
  assert.equal(moneyCents('40.09'), 4009)
  for (const bad of ['1e3', '-1', '9.001', '', '10000000000000000']) assert.equal(moneyCents(bad), null)
  assert.deepEqual(investmentQuote({ price: 10000, daily: 400, days: 30 }, 3), { cost: 30000, daily: 1200, total: 36000 })
  assert.deepEqual(withdrawalQuote(4000, 200), { amount: 4000, fee: 200, debit: 4200 })
})

test('egg rewards round by cents and Singapore dates switch at local midnight', () => {
  assert.equal(eggReward(1000, 0, 93), 930)
  assert.equal(eggReward(1000, 995, 93), 2)
  assert.equal(eggReward(1000, 999, 93), 1)
  assert.equal(singaporeDate(new Date('2026-12-02T16:30:00Z')), '2026-12-03')
})
