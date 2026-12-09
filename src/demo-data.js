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

export const articles = [
  { id: 'rental', title: ['如何出租账号？', 'How do I rent out an account?'], body: ['在首页选择要出租的账号，填写账号资料，阅读租赁条款并提交。审核通过后的次日新加坡时间 12:00 发放首笔租金，之后每日发放。', 'Choose an account type on Home, fill in the account details, read the rental terms and submit. The first rent is paid at noon Singapore time the day after approval.'], keywords: /出租|审核|租金|rent|review/i },
  { id: 'bep20', title: ['如何获得 BEP20 地址？', 'How do I find a BEP20 address?'], body: ['在支持 BNB Smart Chain 的钱包打开收款页面，选择 BEP20 网络并复制地址。保存前请确认地址为你的钱包地址。', 'Open the receive screen in a wallet that supports BNB Smart Chain, select BEP20 and copy the address. Confirm it belongs to your wallet before saving.'], keywords: /bep20|地址|钱包|wallet|address/i },
  { id: 'funds', title: ['充值和提现如何处理？', 'How do deposits and withdrawals work?'], body: ['充值时请使用与页面一致的代币和网络。提现使用 USDT · BEP20，金额和手续费会在提交前分别显示。', 'Use the token and network shown on the deposit page. Withdrawals use USDT on BEP20. The amount and fee are listed before confirmation.'], keywords: /充值|提现|手续费|deposit|withdraw|fee/i },
]

export const terms = [
  ['出租会员应提供可正常使用的账号资料，并保留账号所有权。', 'Members provide accounts that can be used normally and retain ownership.'],
  ['每笔申请按确认时的日租金和收益周期结算，审核通过后次日 12:00（新加坡时间）开始按日发放。', 'Each application uses the agreed daily rent and term. Daily payments begin at noon Singapore time the day after approval.'],
  ['合同期间空置照付，账号参考成本仅用于展示。', 'Rent is paid during the term even while the account is vacant. The reference cost is for display.'],
]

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
