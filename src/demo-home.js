import arenaIcon from './assets/icons/game.webp'
import eliteIcon from './assets/icons/shield.webp'
import collectionIcon from './assets/icons/gem.webp'

export const rentals = [
  { id: 'arena', name: ['竞技游戏账号', 'Competitive Game Account'], cost: 100, daily: 6, days: 30, iconUrl: arenaIcon, tone: 'violet' },
  { id: 'elite', name: ['精英段位账号', 'Elite Rank Account'], cost: 200, daily: 10, days: 30, iconUrl: eliteIcon, tone: 'blue' },
  { id: 'collection', name: ['典藏游戏账号', 'Collector Game Account'], cost: 300, daily: 16, days: 30, iconUrl: collectionIcon, tone: 'rose' },
]

export const navigation = [
  { id: 'home', icon: 'home' },
  { id: 'events', icon: 'gift' },
  { id: 'shop', icon: 'gift' },
  { id: 'team', icon: 'users' },
  { id: 'profile', icon: 'user' },
]

export const copy = {
  brand: ['3652.AI', '3652.AI'],
  language: ['语言', 'Language'],
  balance: ['可用余额', 'Available balance'],
  deposit: ['充值', 'Deposit'],
  withdraw: ['提现', 'Withdraw'],
  today: ['今日收益', 'Today’s earnings'],
  total: ['总收益', 'Total earnings'],
  agents: ['代理争霸', 'Agent rankings'],
  egg: ['砸金蛋', 'Golden egg'],
  help: ['帮助中心', 'Help center'],
  support: ['在线客服', 'Live support'],
  projects: ['出租账号', 'Rental accounts'],
  daily: ['每日收益', 'Daily earnings'],
  cost: ['账号成本', 'Reference cost'],
  days: ['收益周期', 'Rental period'],
  unit: ['天', 'days'],
  projectTotal: ['总收益', 'Total earnings'],
  profit: ['收益率', 'Return rate'],
  rent: ['出租', 'Rent out'],
  home: ['首页', 'Home'],
  events: ['活动', 'Events'],
  shop: ['商城', 'Shop'],
  shopOrders: ['购买记录', 'Purchases'],
  team: ['团队', 'Team'],
  profile: ['个人', 'Profile'],
  close: ['关闭', 'Close'],
}
