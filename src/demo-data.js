import { rentals } from './demo-home.js'

export const member = { account: 'rental-local', invite: 'RENT2026' }
export const withdrawal = { minimum: 1000, fee: 200 }

export const rentalFields = {
  arena: [['account', '游戏账号', 'Game account', true], ['region', '区服', 'Server or region', true], ['note', '备注', 'Notes', false]],
  elite: [['account', '游戏账号', 'Game account', true], ['rank', '当前段位', 'Current rank', true]],
  collection: [['account', '游戏账号', 'Game account', true], ['collection', '典藏内容', 'Collection details', true], ['note', '备注', 'Notes', false]],
}

export const tiers = [
  { id: 'rental', name: ['邀请好友出租', 'Invite friends to rent out'], rule: ['好友首次出租审核通过', 'A friend’s first rental is approved'], steps: [[3, 1000], [5, 2000], [10, 5000]] },
  { id: 'purchase', name: ['邀请好友购买', 'Invite friends to purchase'], rule: ['好友首次购买成功', 'A friend completes a first purchase'], steps: [[2, 800], [5, 2500]] },
]

export const team = [
  [{ phone: '138****1234', date: '2026-11-21', active: true, total: 1500 }, { phone: '139****2841', date: '2026-11-23', active: false, total: 0 }],
  [{ phone: '136****7788', date: '2026-11-25', active: true, total: 640 }],
  [{ phone: '137****0971', date: '2026-11-26', active: true, total: 220 }],
]

export const rank = {
  issue: '2026-48', pool: 100000, shares: [0.5, 0.3, 0.2],
  entries: [{ phone: '138****1234', count: 18 }, { phone: '139****2841', count: 12, me: true }, { phone: '136****7788', count: 7 }, { phone: '137****0971', count: 4 }],
}

export function initialDemo() {
  const now = Date.now()
  return {
    balance: 128460, teamReward: 2360, rankClaimed: false, rankEnds: now + 86400000, rankStartsNext: now + 2 * 86400000,
    address: '', signedIn: true, passwordDigest: '', chat: [], pendingDeposits: [],
    egg: { progress: 0, attempts: 0, target: 1000, firstPercent: 93, round: 1 },
    tasks: { rental: { step: 0, count: 3 }, purchase: { step: 0, count: 1 } },
    shopItems: [],
    rentalRecords: [
      ...[0, 1, 1, 2, 0].map((index, position) => ({
        id: 'rental-' + position, project: rentals[index].id, daily: rentals[index].daily,
        days: rentals[index].days, status: ['active', 'active', 'active', 'ended', 'rejected'][position],
        time: now - (position + 1) * 86400000, reason: ['提交的账号资料不完整', 'Incomplete account information'],
      })),
    ],
    ledger: [
      { id: 'opening-rent', type: 'rentalIncome', amount: 1800, time: now - 300000 },
      { id: 'opening-deposit', type: 'deposit', amount: 5000, time: now - 86400000 },
    ],
  }
}
