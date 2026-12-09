<script setup>
import PublishedGuide from './PublishedGuide.vue'
import { computed, nextTick, onMounted, onUnmounted, ref, watch } from 'vue'
import AppIcon from './AppIcon.vue'
import DialogSheet from './DialogSheet.vue'
import PageTitle from './PageTitle.vue'
import LoadState from './LoadState.vue'
import MenuIcon from './MenuIcon.vue'
import EmptyState from './EmptyState.vue'
import RecordPager from './RecordPager.vue'
import AgentContest from './AgentContest.vue'
import EggGame, { eggImpactMs } from './EggGame.vue'
import { articles, rank, team, tiers } from './demo-data.js'
import { singaporeDate } from './business-rules.js'
import { demo } from './demo-platform.js'
import { api, assetUrl, live, requestIdentity, server, useRemote } from './member-api.js'

const { route, go, l, local, t, money, state, locale, dateTime, notify, clock, claimRank, claimTask, claimTeam, hitEgg, inviteUrl, copyText, authenticated } = demo
const panel = ref('')
const guestSupport = computed(() => !authenticated.value)
function supportSessionId() {
  const key = 'rental-guest-support-session'
  let id = sessionStorage.getItem(key)
  if (!id) {
    id = crypto.randomUUID()
    sessionStorage.setItem(key, id)
  }
  return id
}
const activityStatus = {
  upcoming: ['未开始', 'Upcoming'], active: ['进行中', 'Live'], confirming: ['排名确认中', 'Rankings being confirmed'],
  settled: ['已结算', 'Settled'], closed: ['已结束', 'Ended'],
}
const level = ref(0)
const teamPage = ref(1)
const helpSearch = ref('')
const helpTopics = {
  rental: { summary: ['出租流程与首笔租金发放时间', 'Rental steps and the first payout'], keywords: ['出租 审核 租金 账号', 'rent approval rental account'] },
  bep20: { summary: ['从币安英文版获取 USDT · BEP20 地址', 'Find a USDT BEP20 address in the Binance app'], keywords: ['地址 钱包 收款 BEP20', 'address wallet payout BEP20'] },
  'google-app-password': { summary: ['开启两步验证并生成应用专用密码', 'Turn on 2-Step Verification and create an app password'], keywords: ['谷歌 Gmail 两步验证 应用专用密码', 'Google Gmail 2-step verification app password'] },
  deposit: { summary: ['选择网络、确认转账和查询到账', 'Choose a network and confirm a transfer'], keywords: ['充值 转账 到账', 'deposit transfer credit'] },
  withdrawal: { summary: ['绑定地址、提交提现和查询到账', 'Save an address and request a withdrawal'], keywords: ['提现 地址 到账', 'withdraw payout funds'] },
  investment: { summary: ['历史投资订单的本金和发放时间', 'Principal and payouts for historical investment orders'], keywords: ['投资 本金 历史订单', 'investment principal historical'] },
  shop: { summary: ['购买后提交出租或提货', 'Rent out or request pickup after purchase'], keywords: ['商城 购买 提货', 'shop purchase pickup'] },
}
const article = computed(() => articles.find((entry) => entry.id === (route.value.name === 'payout-guide' ? 'bep20' : route.value.id)))
const remotePages = ['events', 'team', 'agents', 'egg', 'help', 'article', 'payout-guide']
const remoteKey = () => {
  const { name, id } = route.value
  if (!remotePages.includes(name) && name !== 'support') return null
  return [name, id, locale.value, level.value, teamPage.value, guestSupport.value].join('|')
}
const remote = useRemote(remoteKey, async () => {
  const query = { language: locale.value }
  switch (route.value.name) {
    case 'events': return api('activities/invite-tasks')
    case 'team': return api('team', { query: { level: level.value + 1, page: teamPage.value } })
    case 'agents': return api('activities/agent-contest')
    case 'egg': return api('activities/golden-egg')
    case 'help': return api('help/articles', { query })
    case 'payout-guide': return api('help/payout-address', { query })
    case 'article': {
      const id = route.value.id
      if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(id)) throw new Error(l('文章不存在', 'Article not found'))
      try { return await api('help/articles/' + id, { query }) }
      catch (failure) {
        if (id === 'bep20' && failure.status === 404) return api('help/payout-address', { query })
        throw failure
      }
    }
    default: return guestSupport.value
      ? api('support/guest/conversation', { query: { ...query, session_id: supportSessionId() } })
      : api('support/conversation', { query })
  }
}, { pageCopy: true })
const payload = remote.data
const eventContest = computed(() => live ? payload.value?.overview?.agent_contest?.contest : contest.value)
const eventContestState = computed(() => live ? payload.value?.overview?.agent_contest?.status : rankStatus.value)
const eventEggPrize = computed(() => live ? payload.value?.overview?.egg_target_cents : state.egg.target)
const rankStatus = computed(() => live ? payload.value?.status : clock.value < state.rankEnds ? 'active' : clock.value < state.rankStartsNext ? 'settled' : 'closed')
const contest = computed(() => live ? payload.value?.contest : {
  number: rank.issue, prize_cents: rank.pool, starts_at: state.rankEnds - 7 * 86400000, ends_at: state.rankEnds, next_starts_at: state.rankStartsNext,
})
const rankEntries = rank.entries.map((entry, index) => ({ rank: index + 1, phone: entry.phone, activated_count: entry.count, prize_cents: Math.round(rank.pool * (rank.shares[index] ?? 0)) }))
const myRank = computed(() => live ? payload.value?.my_rank : {
  ...rankEntries[rank.entries.findIndex((entry) => entry.me)],
  claim_status: state.rankClaimed ? 'claimed' : rankStatus.value === 'closed' ? 'expired' : rankStatus.value === 'active' ? 'pending' : 'claimable',
})
const scoreboard = computed(() => live ? { podium: payload.value?.podium ?? [], rankings: payload.value?.rankings ?? [] } : { podium: rankEntries.slice(0, 3), rankings: rankEntries })
const teamMembers = computed(() => {
  if (!live) return team[level.value]
  if (payload.value?.level !== level.value + 1 || payload.value?.pagination?.page !== teamPage.value) return []
  return payload.value.members.map((entry) => ({ phone: entry.phone, date: dateTime(Date.parse(entry.registered_at)), active: entry.active, total: entry.commission_cents }))
})
const teamCount = computed(() => live ? payload.value?.total_members ?? null : team.flat().length)
const teamActiveCount = computed(() => {
  if (!live) return team.flat().filter((member) => member.active).length
  const counts = [1, 2, 3].map((depth) => payload.value?.level_totals?.[depth]?.active_members)
  return counts.every(Number.isInteger) ? counts.reduce((total, count) => total + count, 0) : null
})
const teamAmount = computed(() => live ? payload.value?.claimable_cents ?? null : state.teamReward)
const teamLevelTotals = computed(() => {
  const depth = level.value + 1
  if (!live) {
    const members = team[level.value]
    return { total_members: members.length, active_members: members.filter((member) => member.active).length }
  }
  return payload.value?.level_totals?.[depth] ?? {
    total_members: payload.value?.level === depth ? payload.value.pagination?.total : null,
  }
})
const taskCards = computed(() => tiers.map((task) => {
  if (live) return { ...task, ...payload.value?.[task.id] }
  const { step, count } = state.tasks[task.id]
  const tier = task.steps[step]
  return { ...task, position: step + 1, total_tiers: task.steps.length, progress: count, target: tier?.[0], reward_cents: tier?.[1], status: !tier ? 'completed' : count >= tier[0] ? 'claimable' : 'in_progress' }
}))
const claimableTasks = computed(() => taskCards.value.filter(({ status }) => status === 'claimable').length)
const noInviteTasks = computed(() => taskCards.value.every(({ status }) => status === 'unconfigured'))
const visibleTasks = computed(() => taskCards.value.filter(({ status }) => status))
function tierFill(task, tier) {
  if (tier < task.position) return 100
  return tier === task.position ? Math.min(100, 100 * task.progress / task.target) : 0
}
const egg = computed(() => live ? payload.value?.round : {
  chances: demo.demoEggChances.value, progress_cents: state.egg.progress, target_cents: state.egg.target,
})
const shareUrl = computed(() => live ? payload.value?.invite_url || inviteUrl.value : inviteUrl.value)
const hitting = ref(false)
const eggSmashing = ref(false)
const canShare = typeof navigator.share === 'function'
const eggGame = ref(null)
const eggCredit = ref(0)
const lastEggAward = ref(null)
const inviteFeedback = ref('')
let pageUnmounted = false
let poll
const actionBusy = ref(false)
const actionError = ref('')
const identity = requestIdentity()
const supportIdentity = requestIdentity()
const chatRetry = ref(null)
const guestMessages = ref([])
const chatText = ref('')
const chatList = ref(null)
const chatInput = ref(null)
const viewportHeight = ref('')
const chatIntro = ['你好，我可以帮你了解出租、商城和资金操作。', 'Hi, I can help with rentals, purchases and balance questions.']
watch(guestSupport, () => {
  if (route.value.name !== 'support') return
  payload.value = null
  chatText.value = ''
  chatRetry.value = null
  actionError.value = ''
  supportIdentity.reset()
}, { flush: 'sync' })
const recentPrizes = [
  { phone: '234***3232', credited_cents: 43400 },
  { phone: '139****2841', credited_cents: 930 },
  { phone: '136****7788', credited_cents: 1000 },
]
const eggWinners = computed(() => live ? (payload.value?.recent_winners ?? []).filter((row) => row.phone) : recentPrizes)
const helpArticles = computed(() => live
  ? (payload.value ?? []).map((entry) => ({ id: entry.slug, title: entry.title.text }))
  : articles.map((entry) => ({ id: entry.id, title: local(entry.title) })))
const normalizedSearch = (value) => value.normalize('NFKC').toLocaleLowerCase(locale.value)
const visibleArticles = computed(() => {
  const terms = normalizedSearch(helpSearch.value.trim()).split(/\s+/).filter(Boolean)
  return helpArticles.value.flatMap((entry) => {
    const topic = Object.hasOwn(helpTopics, entry.id) ? helpTopics[entry.id] : null
    const summary = topic ? local(topic.summary) : ''
    const searchable = normalizedSearch([entry.title, entry.id, summary, ...(topic?.keywords ?? [])].join(' '))
    return terms.every((term) => searchable.includes(term))
      ? [{ ...entry, summary }]
      : []
  })
})
const articleTitle = computed(() => live ? payload.value?.title?.text : article.value && local(article.value.title))
const articleBody = computed(() => live ? payload.value?.body?.text : article.value && local(article.value.body))
const supportName = computed(() => live ? payload.value?.name?.text || t('support') : t('support'))
const supportGreeting = computed(() => live ? payload.value?.greeting?.text || '' : guestSupport.value
  ? l('你可以咨询注册、登录和其他公开问题。', 'Ask about registration, signing in, or other general topics.')
  : local(chatIntro))
const supportAvatar = computed(() => live ? assetUrl(payload.value?.avatar_url) : '')
const messages = computed(() => live ? (payload.value?.messages ?? []).map((entry) => ({
  id: entry.id, exchangeId: entry.exchange_id, own: entry.role === 'member', text: entry.message,
  status: entry.state, requestId: entry.request_id, at: entry.created_at,
  handoffUrl: entry.handoff_url, handoffLabel: entry.handoff_label,
})) : guestSupport.value ? guestMessages.value :
  state.chat.map((entry, index) => ({ ...entry, id: index, text: entry.own ? entry.text : local(entry.text) })))
const chatRows = computed(() => {
  const today = singaporeDate()
  const formatter = new Intl.DateTimeFormat(locale.value, { dateStyle: 'medium', timeZone: 'Asia/Singapore' })
  let lastDay = ''
  return messages.value.map((entry) => {
    const date = new Date(entry.at)
    if (!Number.isFinite(date.getTime())) return entry
    const day = singaporeDate(date)
    const marker = day === lastDay ? '' : day === today ? l('今天', 'Today') : formatter.format(date)
    lastDay = day
    const linkedArticle = articles.find((item) => item.id === entry.articleId)
    return { ...entry, marker, articleTitle: linkedArticle && local(linkedArticle.title) }
  })
})

async function crush() {
  if (hitting.value || !egg.value) return
  if (!egg.value.chances) {
    openInvite('eggNoChances')
    return
  }
  actionError.value = ''
  hitting.value = true
  lastEggAward.value = null
  const previous = egg.value
  const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches
  const playCrack = eggGame.value?.prepareCrackSound()
  const waitForImpact = () => {
    if (reduceMotion) return Promise.resolve()
    eggSmashing.value = true
    return new Promise((resolve) => setTimeout(resolve, eggImpactMs))
  }
  try {
    let outcome
    let nextRound
    if (live) {
      const body = { request_id: identity.get('egg') }
      const result = await api('activities/golden-egg/smash', { method: 'POST', body })
      identity.reset()
      server.balance = result.balance_cents
      nextRound = result.round
      outcome = { reward: result.awarded_cents, progress: result.progress_cents, credited: result.credited_cents }
      if (pageUnmounted) return
      await waitForImpact()
    } else {
      await waitForImpact()
      if (pageUnmounted) return
      const result = hitEgg()
      if (!result) return
      outcome = { ...result, credited: result.full ? previous.target_cents : 0 }
    }
    if (pageUnmounted) return
    playCrack?.()
    if (!reduceMotion) await eggGame.value.animateReward(outcome, previous)
    if (pageUnmounted) return
    lastEggAward.value = outcome.reward
    eggCredit.value = outcome.credited
    if (live) {
      payload.value = { ...payload.value, round: nextRound }
      remote.reload()
    }
  } catch (failure) {
    if (!pageUnmounted) actionError.value = failure.message
  } finally {
    eggGame.value?.clearRewardVisuals()
    eggSmashing.value = false
    hitting.value = false
  }
}

async function claim(kind) {
  if (!live) {
    if (kind === 'team') claimTeam()
    else if (kind === 'contest') claimRank()
    else claimTask(kind)
    return
  }
  if (actionBusy.value) return
  actionBusy.value = true
  actionError.value = ''
  try {
    const call = kind === 'team' ? ['team/commission/claim', { request_id: identity.get('team') }]
      : kind === 'contest' ? ['activities/agent-contest/' + contest.value.id + '/claim', {}]
        : ['activities/invite-tasks/' + kind + '/claim', { tier_id: payload.value[kind].tier_id }]
    const result = await api(call[0], { method: 'POST', body: call[1] })
    identity.reset()
    server.balance = result.balance_cents
    if (result.credited_cents > 0) notify(l('奖励已到账 ', 'Reward credited ') + '+' + money(result.credited_cents) + ' USD')
    await remote.reload()
  } catch (failure) { actionError.value = failure.message }
  finally { actionBusy.value = false }
}

function openInvite(view = 'invite') {
  inviteFeedback.value = ''
  panel.value = view
}

function copyInvite() {
  return copyText(shareUrl.value, l('邀请链接已复制', 'Invite link copied'), (message) => { inviteFeedback.value = message })
}

function openMemberInvite() {
  if (shareUrl.value) openInvite()
  else go('profile')
}

async function share() {
  if (!shareUrl.value) return
  if (!canShare) {
    openInvite()
    return
  }
  try { await navigator.share({ title: t('brand'), url: shareUrl.value }) } catch (error) {
    if (error.name !== 'AbortError') inviteFeedback.value = l('分享失败，请复制链接', 'Sharing failed. Copy the link instead.')
  }
}

async function sendChat(retry = false) {
  const text = retry ? chatRetry.value?.text : chatText.value.trim()
  if (!text || actionBusy.value) return
  if (!live && guestSupport.value) {
    actionBusy.value = true
    actionError.value = ''
    try {
      const match = articles.find((entry) => entry.keywords.test(text))
      const reply = local(match?.body ?? ['暂未找到相关说明。', 'No matching help article was found.'])
      const id = guestMessages.value.length
      const at = Date.now()
      guestMessages.value.push({ id, own: true, text, at }, { id: id + 1, own: false, text: reply, at, articleId: match?.id })
      chatText.value = ''
    } catch {
      actionError.value = l('客服暂时无法回复，请重试。', 'Support is temporarily unavailable. Try again.')
    } finally {
      actionBusy.value = false
    }
    return
  }
  if (live) {
    const language = retry ? chatRetry.value.language : locale.value
    const requestId = retry ? chatRetry.value.id : supportIdentity.get({ text, language })
    actionBusy.value = true
    actionError.value = ''
    chatText.value = ''
    chatRetry.value = { text, language, id: requestId }
    try {
      const body = { message: text, language, request_id: requestId }
      if (guestSupport.value) body.session_id = supportSessionId()
      const result = await api(guestSupport.value ? 'support/guest' : 'support/messages', { method: 'POST', body })
      if (result.state !== 'processing') { chatRetry.value = null; supportIdentity.reset() }
    } catch (failure) { actionError.value = failure.message }
    finally { await remote.reload(); actionBusy.value = false }
    return
  }
  const at = Date.now()
  state.chat.push({ own: true, text, at })
  chatText.value = ''
  const match = articles.find((entry) => entry.keywords.test(text))
  state.chat.push({ own: false, text: match?.body ?? ['暂时没有找到匹配的帮助文章，你可以在帮助中心浏览相关主题。', 'I could not find a matching article. You can browse topics in the Help Center.'], at, articleId: match?.id })
}

function recordHandoff(entry) {
  const visitor = guestSupport.value
  const path = 'support/' + (visitor ? 'guest/' : '') + 'handoff/' + entry.exchangeId
  api(path, { method: 'POST', body: visitor ? { session_id: supportSessionId() } : undefined }).catch(() => {})
}

function updateHeight() {
  viewportHeight.value = window.visualViewport ? window.visualViewport.height + 'px' : ''
}

async function scrollChat() {
  await nextTick()
  if (chatList.value) chatList.value.scrollTop = chatList.value.scrollHeight
}
watch([() => messages.value.length, actionBusy, chatRetry, actionError, viewportHeight], scrollChat)
watch(messages, (value) => {
  if (!chatRetry.value || !value.some((message) => message.requestId === chatRetry.value.id &&
    ['answered', 'handoff', 'failed'].includes(message.status))) return
  chatRetry.value = null
  actionError.value = ''
  supportIdentity.reset()
})

onMounted(() => {
  if (live && remoteKey() && ['agents', 'egg', 'support', 'article', 'payout-guide', 'help'].includes(route.value.name)) poll = setInterval(() => moreRecent(), 12000)
  if (route.value.name !== 'support') return
  updateHeight()
  window.visualViewport?.addEventListener('resize', updateHeight)
  scrollChat()
})
onUnmounted(() => {
  pageUnmounted = true
  clearInterval(poll)
  window.visualViewport?.removeEventListener('resize', updateHeight)
})
function moreRecent() {
  if (!actionBusy.value && !hitting.value) remote.reload()
}
</script>

<template>
  <section class="page-stack" :class="{ 'events-hub': route.name === 'events', 'team-page': route.name === 'team', 'egg-page': route.name === 'egg' }">
    <LoadState v-if="live && ['agents', 'egg', 'article', 'payout-guide'].includes(route.name)" :busy="remote.busy.value && !payload" :error="remote.error.value" @retry="remote.reload" />
    <p v-if="actionError && !['events', 'team', 'support'].includes(route.name)" class="inline-message danger" role="alert">{{ actionError }}</p>
    <DialogSheet v-if="panel === 'invite' || panel === 'eggNoChances'" class="activity-invite-sheet" :class="{ 'egg-sheet egg-invite-sheet': route.name === 'egg' }"
      :title="panel === 'eggNoChances' ? l('暂无砸蛋机会', 'No chances left') : l('邀请好友', 'Invite friends')" @close="panel = ''">
      <p v-if="panel === 'eggNoChances'" class="activity-invite-message">{{ l('当前没有砸蛋机会，邀请好友加入即可获得砸蛋机会', 'You have no chances left. Invite friends to join to earn more chances.') }}</p>
      <p v-if="shareUrl" class="address activity-invite-link">{{ shareUrl }}</p>
      <div class="activity-invite-actions">
        <button class="button button-primary" type="button" :disabled="!shareUrl" @click="copyInvite">{{ l('复制链接', 'Copy link') }}</button>
        <button v-if="panel === 'eggNoChances' || canShare" class="button button-secondary" type="button" :disabled="!shareUrl" @click="share">
          {{ panel === 'eggNoChances' ? l('邀请好友', 'Invite friends') : l('分享链接', 'Share link') }}
        </button>
      </div>
      <p v-if="inviteFeedback" class="activity-invite-message" role="status">{{ inviteFeedback }}</p>
      <button v-if="!live && route.name === 'egg' && panel === 'invite'" class="button button-secondary full" @click="state.egg.attempts++; panel = ''; notify(l('已添加本地测试好友，砸蛋机会 +1', 'Local test friend added. One attempt added.'))">{{ l('添加测试好友', 'Add test friend') }}</button>
    </DialogSheet>

    <template v-if="route.name === 'events'">
      <PageTitle :title="t('events')" root />
      <nav class="events-promotions" :aria-label="l('活动入口', 'Promotions')">
        <a class="events-contest" href="#/agents" @click.exact.prevent="go('agents')">
          <span class="events-contest-cup" aria-hidden="true"><AppIcon name="trophy" /></span>
          <div v-if="eventContest" class="events-contest-status">
            <span class="events-contest-period">{{ l('第 {period} 期', 'Period {period}', { period: eventContest.number }) }}</span>
            <span v-if="activityStatus[eventContestState]" class="events-contest-phase" :class="{ 'contest-live-indicator': eventContestState === 'active' }">
              {{ local(activityStatus[eventContestState]) }}
            </span>
          </div>
          <h2>{{ t('agents') }}</h2>
          <p>{{ l('邀请好友激活账号，参与排名', 'Invite friends to activate accounts and compete') }}</p>
          <div class="events-contest-foot">
            <dl>
              <dt>{{ l('本期奖金池', 'Prize pool') }}</dt>
              <dd>{{ eventContest ? money(eventContest.prize_cents) : '—' }}</dd>
            </dl>
            <span class="events-contest-link">{{ l('查看排名', 'View rankings') }}<AppIcon name="chevron" /></span>
          </div>
        </a>
        <a class="events-egg" href="#/egg" @click.exact.prevent="go('egg')">
          <span class="events-egg-icon" aria-hidden="true"><AppIcon name="egg" /></span>
          <span class="events-egg-copy">
            <strong>{{ t('egg') }}</strong>
            <span>{{ l('砸金蛋，免费领取奖励', 'Smash a golden egg for free rewards') }}</span>
          </span>
          <span class="events-egg-prize">
            <strong><bdi>{{ eventEggPrize == null ? '—' : money(eventEggPrize) }}</bdi></strong>
            <span>{{ l('奖金', 'Prize') }}</span>
          </span>
        </a>
      </nav>

      <section class="events-tasks" aria-labelledby="events-tasks-heading">
        <div class="events-tasks-header">
          <h2 id="events-tasks-heading">{{ l('邀请任务', 'Invite tasks') }}</h2>
          <span v-if="claimableTasks" class="events-task-status" data-status="claimable">
            {{ l('{count} 项可领取', '{count} ready to claim', { count: claimableTasks }) }}
          </span>
        </div>
        <LoadState v-if="live" :busy="remote.busy.value && !payload" :error="remote.error.value" @retry="remote.reload" />
        <p v-if="actionError" class="inline-message danger" role="alert">{{ actionError }}</p>
        <EmptyState v-if="noInviteTasks && !remote.busy.value && !remote.error.value"
          :message="l('暂无开放的邀请任务', 'No invite tasks are available')" :action-label="l('查看出租账号', 'Browse rental accounts')" @action="go('home')" />
        <div v-else-if="visibleTasks.length" class="events-task-grid">
          <article v-for="task in visibleTasks" :key="task.id" class="events-task" :data-status="task.status">
            <header class="events-task-header">
              <span class="events-task-icon menu-icon-tile" :data-tone="task.id === 'purchase' ? 'purple' : 'lime'">
                <MenuIcon :name="task.id === 'purchase' ? 'card' : 'game'" />
              </span>
              <div>
                <h3>{{ local(task.name) }}</h3>
                <p>{{ local(task.rule) }}</p>
              </div>
              <div v-if="task.target" class="events-task-reward">
                <strong>{{ money(task.reward_cents) }}</strong>
                <span>{{ task.total_tiers
                  ? l('第 {position}/{total} 档', 'Tier {position}/{total}', { position: task.position, total: task.total_tiers })
                  : l('第 {position} 档', 'Tier {position}', { position: task.position }) }}</span>
              </div>
            </header>
            <template v-if="task.target">
              <div class="events-task-segments" aria-hidden="true">
                <span v-for="tier in task.total_tiers || task.position" :key="tier"><i :style="{ inlineSize: tierFill(task, tier) + '%' }"></i></span>
              </div>
              <div class="events-task-progress">
                <span>{{ l('已邀请 {count} 人', '{count} invited', { count: task.progress }) }}</span>
                <strong>{{ task.progress }} / {{ task.target }}</strong>
              </div>
              <button v-if="task.status === 'claimable'" class="button button-primary" type="button" :disabled="actionBusy" @click="claim(task.id)">
                {{ actionBusy ? l('领取中…', 'Claiming…') : l('立即领取 {amount}', 'Claim {amount} now', { amount: money(task.reward_cents) }) }}
              </button>
              <button v-else class="text-button events-task-invite" type="button" @click="openMemberInvite">
                <span>{{ l('还差 {count} 人，去邀请', '{count} more needed. Invite friends', { count: task.target - task.progress }) }}</span>
                <AppIcon name="chevron" />
              </button>
            </template>
            <p v-else-if="task.status === 'completed'" class="events-task-status" data-status="completed">
              {{ l('全部奖励已领取', 'All rewards claimed') }}
            </p>
            <p v-else-if="task.status === 'unconfigured'" class="events-task-status">{{ l('活动暂未开放', 'Activity unavailable') }}</p>
          </article>
        </div>
      </section>
    </template>
    <template v-else-if="route.name === 'team'">
      <PageTitle :title="t('team')" root>
        <button class="text-button page-title-action-link" type="button" @click="go('team-guide')">
          <AppIcon name="info" /><span>{{ l('团队说明', 'About commissions') }}</span>
        </button>
      </PageTitle>

      <article class="team-summary">
        <div class="team-summary-metrics">
          <dl class="team-commission">
            <dt>{{ l('可领取返佣', 'Available commission') }}</dt>
            <dd>{{ teamAmount === null ? '—' : money(teamAmount) }} <small v-if="teamAmount !== null">USD</small></dd>
          </dl>
          <dl class="team-count">
            <div><dt>{{ l('团队总人数', 'Total team members') }}</dt><dd>{{ teamCount ?? '—' }}</dd></div>
            <div class="team-count-active"><dt>{{ l('已激活人数', 'Active members') }}</dt><dd>{{ teamActiveCount ?? '—' }}</dd></div>
          </dl>
        </div>
        <button class="button button-primary team-claim" type="button" :disabled="!teamAmount || actionBusy" @click="claim('team')">
          {{ actionBusy ? l('领取中…', 'Claiming…') : l('领取返佣', 'Claim commission') }}
        </button>
      </article>
      <p v-if="actionError" class="inline-message danger" role="alert">{{ actionError }}</p>

      <section class="team-directory" aria-labelledby="team-directory-heading">
        <h2 id="team-directory-heading">{{ l('团队成员', 'Team members') }}</h2>
        <div class="team-levels" role="group" :aria-label="l('团队层级', 'Team level')">
          <button
            v-for="depth in 3"
            :key="depth"
            type="button"
            :aria-pressed="level === depth - 1"
            @click="level = depth - 1; teamPage = 1"
          >{{ l('{level}级', 'Level {level}', { level: depth }) }}</button>
        </div>
        <dl class="team-level-metrics" aria-live="polite" aria-atomic="true">
          <div><dt>{{ l('邀请总人数', 'Total invited') }}</dt><dd>{{ teamLevelTotals.total_members ?? '—' }}</dd></div>
          <div class="team-level-active"><dt>{{ l('激活人数', 'Active members') }}</dt><dd>{{ teamLevelTotals.active_members ?? '—' }}</dd></div>
        </dl>
        <LoadState v-if="live" :busy="remote.busy.value" :error="remote.error.value" @retry="remote.reload" />
        <template v-if="!live || (payload && !remote.busy.value && !remote.error.value)">
          <EmptyState v-if="!teamMembers.length" :message="l('本级暂无成员', 'No members on this level')"
            :action-label="level > 0 && teamCount ? l('查看1级成员', 'View level 1 members') : l('邀请好友', 'Invite friends')"
            @action="level > 0 && teamCount ? (level = 0, teamPage = 1) : openMemberInvite()" />
          <ul v-else class="team-members">
            <li v-for="member in teamMembers" :key="member.phone" class="team-member">
              <div class="team-member-details">
                <strong>{{ member.phone }}</strong>
                <time>{{ member.date }}</time>
              </div>
              <div class="team-member-commission">
                <span class="tag" :data-tone="member.active ? 'positive' : undefined">{{ member.active ? l('激活中', 'Active') : l('未激活', 'Inactive') }}</span>
                <strong>{{ money(member.total) }} <small>USD</small></strong>
              </div>
            </li>
          </ul>
        </template>
        <RecordPager v-if="live && payload?.level === level + 1 && payload.pagination" :page="teamPage" :total-pages="payload.pagination.last_page" :busy="remote.busy.value" @change="teamPage = $event" />
      </section>

    </template>
    <template v-else-if="route.name === 'team-guide'">
      <PageTitle :title="l('团队说明', 'About commissions')" fallback="team" />
      <article class="detail-document">
        <PublishedGuide slug="team-guide">
          <p>{{ l('返佣以各级下级实际到账的出租租金为基数。一次领取三个层级的可领取返佣。', 'Commission is based on rental payments received by members across the three levels. One claim collects all available levels.') }}</p>
        </PublishedGuide>
      </article>
    </template>
    <template v-else-if="route.name === 'agents'">
      <PageTitle :title="t('agents')" fallback="events">
        <button class="text-button contest-rules-trigger" type="button" @click="go('agent-rules')">
          {{ l('规则', 'Rules') }}
        </button>
      </PageTitle>
      <EmptyState v-if="live && payload && !contest && !remote.busy.value && !remote.error.value"
        :message="l('比赛暂未开放', 'No contest is available')" :action-label="l('返回活动页', 'Back to activities')" @action="go('events')" />
      <AgentContest v-if="contest" :contest="contest" :status="rankStatus" :my-rank="myRank"
        :podium="scoreboard.podium" :rankings="scoreboard.rankings" :busy="actionBusy" :local-demo="!live"
        @claim="claim('contest')" @invite="openMemberInvite" @close-demo="state.rankEnds = Date.now()" @empty-action="rankStatus === 'active' ? openMemberInvite() : go('events')" />
    </template>
    <template v-else-if="route.name === 'agent-rules'">
      <PageTitle :title="l('代理争霸规则', 'Agent contest rules')" fallback="agents" />
      <article class="detail-document">
        <PublishedGuide slug="agent-rules">
          <ul class="contest-rules-list">
            <li>{{ l('按本期邀请的有效激活人数排名。', 'Ranking is based on eligible activations from your referrals this period.') }}</li>
            <li>{{ l('前三名按 50% / 30% / 20% 分配奖金。', 'The top three receive 50%, 30% and 20% of the pool.') }}</li>
          </ul>
        </PublishedGuide>
      </article>
    </template>

    <template v-else-if="route.name === 'egg'">
      <PageTitle :title="t('egg')" fallback="events">
        <button class="text-button contest-rules-trigger" type="button" @click="go('egg-rules')">{{ l('规则', 'Rules') }}</button>
      </PageTitle>
      <EggGame v-if="egg" ref="eggGame" :round="egg" :winners="eggWinners" :hitting="hitting" :smashing="eggSmashing" :can-invite="!!shareUrl"
        :credited-cents="eggCredit" :last-award="lastEggAward" @smash="crush" @invite="openInvite()" @withdraw="go('withdraw')" />
    </template>
    <template v-else-if="route.name === 'egg-rules'">
      <PageTitle :title="l('砸金蛋规则', 'Golden egg rules')" fallback="egg" />
      <article class="detail-document">
        <PublishedGuide slug="egg-rules">
          <ul class="contest-rules-list">
            <li>{{ l('每天免费砸一次，新加坡时间 00:00 刷新，不累积。每轮首砸另外免费。', 'One free smash resets at midnight Singapore time and does not roll over. Each round also starts with a free smash.') }}</li>
            <li>{{ l('每邀请一位好友注册，可获得一次砸金蛋机会。', 'Each friend who signs up through your invite earns you one smash.') }}</li>
            <li>{{ l('每次砸中的金额计入本轮累计，达到活动门槛后转入可用余额，可前往提现页面办理。', 'Each smash adds to your round total. At the activity threshold, the reward goes to your available balance. Withdraw from the Withdraw page.') }}</li>
            <li>{{ l('奖励入账后自动开启下一轮，本轮未用的邀请机会清零。', 'A new round starts after payout. Unused invite chances from the previous round expire.') }}</li>
          </ul>
        </PublishedGuide>
      </article>
    </template>

    <template v-else-if="route.name === 'help'">
      <PageTitle class="help-toolbar" :title="t('help')" :fallback="authenticated ? 'profile' : 'home'" />
      <section class="detail-banner help-hero" aria-labelledby="help-hero-title">
        <span class="detail-icon help-hero-icon menu-icon-tile" data-tone="blue"><MenuIcon name="help" /></span>
        <div>
          <h2 id="help-hero-title">{{ l('有什么可以帮你？', 'How can we help?') }}</h2>
          <p>{{ l('出租、商城和资金操作的常见问题', 'Common questions about rentals, purchases and payments') }}</p>
        </div>
      </section>
      <label class="help-search">
        <MenuIcon name="search" />
        <input v-model="helpSearch" type="search" :aria-label="l('搜索帮助文章', 'Search help articles')"
          :placeholder="l('搜索问题，如：提现、地址', 'Search, e.g. withdrawals or address')" />
      </label>
      <section class="help-faq" aria-labelledby="help-faq-title">
        <h2 id="help-faq-title">{{ l('常见问题', 'Frequently asked questions') }}</h2>
        <LoadState v-if="live" :busy="remote.busy.value && !payload" :error="remote.error.value" @retry="remote.reload" />
        <ul v-if="visibleArticles.length" class="detail-panel help-topic-list">
          <li v-for="entry in visibleArticles" :key="entry.id">
            <a class="help-topic" :href="'#/article/' + encodeURIComponent(entry.id)" @click.exact.prevent="go('article', encodeURIComponent(entry.id))">
              <span>{{ entry.title }}<small v-if="entry.summary">{{ entry.summary }}</small></span>
              <AppIcon name="chevron" class="help-topic-arrow" />
            </a>
          </li>
        </ul>
        <p v-else-if="!live || (payload && !remote.busy.value && !remote.error.value)" class="help-empty" role="status">
          {{ helpArticles.length ? l('没有找到相关问题，试试在线客服', 'No matching questions. Try online support.') : l('暂无帮助文章', 'No help articles yet') }}
        </p>
      </section>
      <div class="help-contact">
        <div>
          <strong>{{ l('没找到答案？', 'Still need help?') }}</strong>
          <p>{{ l('在线客服帮你解答', 'Online support can help') }}</p>
        </div>
        <a class="button button-primary" href="#/support" @click.exact.prevent="go('support')">{{ t('support') }}</a>
      </div>
    </template>
    <template v-else-if="route.name === 'article' || route.name === 'payout-guide'">
      <PageTitle :title="articleTitle || t('help')" fallback="help" />
      <article v-if="articleBody" class="detail-document">
        <div v-if="live && payload?.body_html" class="article-rich-body" v-html="payload.body_html"></div>
        <p v-else class="content-copy">{{ articleBody }}</p>
      </article>
      <EmptyState v-else-if="!live" :message="l('文章不存在', 'Article not found')" :action-label="t('help')" @action="go('help')" />
    </template>
    <template v-else-if="route.name === 'support'">
      <section class="chat-layout detail-chat" :style="{ '--chat-viewport': viewportHeight }">
        <PageTitle class="chat-header" :title="supportName" :fallback="guestSupport ? 'login' : 'home'">
          <a class="chat-help" href="#/help" @click.exact.prevent="go('help')">{{ t('help') }}</a>
        </PageTitle>
        <ul ref="chatList" class="chat-messages" aria-live="polite">
          <li v-if="live && (remote.busy.value && !payload || remote.error.value)"><LoadState :busy="remote.busy.value && !payload" :error="remote.error.value" @retry="remote.reload" /></li>
          <li v-if="!messages.length && supportGreeting" class="chat-day">{{ l('今天', 'Today') }}</li>
          <li v-if="supportGreeting" class="chat-message">
            <span class="support-avatar"><img v-if="supportAvatar" :src="supportAvatar" alt="" /><MenuIcon v-else name="headset" /></span>
            <div class="chat-bubble">{{ supportGreeting }}</div>
          </li>
          <li v-if="!supportGreeting && !messages.length && (!live || (payload && !remote.error.value))" class="chat-empty">
            <EmptyState :message="l('暂无客服消息', 'No support messages yet')" :action-label="l('开始咨询', 'Start a conversation')" @action="chatInput?.focus()" />
          </li>
          <template v-for="entry in chatRows" :key="entry.id">
            <li v-if="entry.marker" class="chat-day">{{ entry.marker }}</li>
            <li class="chat-message" :class="{ own: entry.own }">
              <span v-if="!entry.own" class="support-avatar"><img v-if="supportAvatar" :src="supportAvatar" alt="" /><MenuIcon v-else name="headset" /></span>
              <div class="chat-bubble">
                <p>{{ entry.text }}</p>
                <a v-if="entry.handoffUrl" class="chat-article" :href="entry.handoffUrl"
                  target="_blank" rel="noopener noreferrer" @click="recordHandoff(entry)">
                  <strong>{{ entry.handoffLabel }}</strong><AppIcon name="chevron" />
                </a>
                <a v-if="entry.articleTitle" class="chat-article" :href="'#/article/' + entry.articleId" @click.exact.prevent="go('article', entry.articleId)">
                  <span><strong>{{ entry.articleTitle }}</strong><small>{{ l('查看完整帮助文章', 'Read the full help article') }}</small></span>
                  <AppIcon name="chevron" />
                </a>
              </div>
            </li>
          </template>
          <li v-if="actionBusy" class="chat-message" role="status">
            <span class="support-avatar" aria-hidden="true"><MenuIcon name="headset" /></span>
            <div class="chat-bubble chat-typing" :aria-label="l('正在等待客服回复', 'Waiting for a reply')"><i></i><i></i><i></i></div>
          </li>
          <li v-if="actionError || (chatRetry && !actionBusy)" class="chat-status" :role="actionError ? 'alert' : 'status'">{{ actionError || l('正在等待客服回复', 'Waiting for a reply') }}
            <button v-if="chatRetry && !actionBusy" class="text-button" @click="sendChat(true)">{{ l('重试', 'Retry') }}</button>
          </li>
        </ul>
        <form class="chat-form" @submit.prevent="sendChat()">
          <input ref="chatInput" v-model="chatText" :placeholder="l('输入你的问题', 'Enter your message')" :aria-label="l('输入你的问题', 'Enter your message')"
            :readonly="guestSupport && actionBusy" autocomplete="off" enterkeyhint="send" maxlength="500" />
          <button class="button button-primary chat-send" type="submit" :aria-label="l('发送', 'Send')" :disabled="!chatText.trim() || actionBusy"><AppIcon name="chevron" /></button>
        </form>
      </section>
    </template>
  </section>
</template>

<style src="./events.css"></style>

<style src="./team.css"></style>
<style src="./help.css"></style>
<style src="./support.css"></style>

<style scoped>
:global(html:has(.egg-page)) { background: #0b291e; }
:global(#app:has(.egg-page)) {
  --neon-ink: #fff2d5;
  --page: #0b291e;
  --surface: #12392b;
  --chrome: #0d3023;
  --muted: #c5d8c4;
  --line: #476854;
  --subtle: #21513b;
  --secondary-surface: #163f2e;
  --secondary-line: #5b785d;
  --neon-card-line: #496c53;
  --accent: #ffca70;
  --accent-edge: #ffca70;
  --accent-hover: #ffdb99;
  --accent-text: #ffda89;
  --on-accent: #2e1d08;
  --positive: #aee6b8;
  --control-icon-filter: brightness(0) invert(.88);
  --sheet-overlay: #03190fe0;
  color: var(--neon-ink);
  color-scheme: dark;
  background: radial-gradient(ellipse at 50% 38%, #174630, var(--page) 72%);
}
.egg-sheet { border-color: var(--secondary-line); background: linear-gradient(160deg, #174630, #0b291e 78%); }
.egg-sheet :deep(.sheet-header) { background: #174630; color: var(--accent-text); }
.activity-invite-sheet { inset: 0; width: min(calc(100% - 32px), 400px); margin: auto; border-radius: 16px; }
.activity-invite-sheet :deep(.sheet-body) { padding-bottom: 16px; }
.activity-invite-message { margin-block: 5px 11px; color: var(--muted); }
.activity-invite-link { margin-block: 0 11px; padding: 8px 10px; border: 1px solid var(--line); border-radius: 8px; background: var(--secondary-surface); font-size: 13px; }
.activity-invite-actions { display: grid; grid-auto-columns: minmax(0, 1fr); grid-auto-flow: column; gap: 8px; }
.contest-rules-trigger { min-inline-size: var(--touch-size); font-weight: 650; }
.contest-rules-list { display: grid; gap: 8px; margin: 0; padding-inline-start: 1.25em; color: var(--muted); line-height: 1.65; }
</style>
