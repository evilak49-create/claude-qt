import test from 'node:test'
import assert from 'node:assert/strict'
import { moneyCents, investmentQuote, withdrawalQuote, eggReward, singaporeDate } from './src/business-rules.js'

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
