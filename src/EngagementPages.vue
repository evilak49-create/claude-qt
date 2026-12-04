<script setup>
import { computed, nextTick, onMounted, onUnmounted, ref, watch } from 'vue'
import AppIcon from './AppIcon.vue'
import DialogSheet from './DialogSheet.vue'
import PageTitle from './PageTitle.vue'
import LoadState from './LoadState.vue'
import RecordPager from './RecordPager.vue'
import { articles, rank, team, tiers } from './demo-data.js'
import { demo } from './demo-platform.js'
import { api, assetUrl, live, requestIdentity, server, useRemote } from './member-api.js'

const { route, go, l, local, t, money, state, locale, dateTime, notify, clock, claimRank, claimTask, claimTeam, hitEgg, inviteUrl, copyText } = demo
const panel = ref('')
const activities = [
  { id: 'agents', icon: 'trophy', description: ['邀请好友激活账号，参与排名', 'Invite friends to activate accounts and compete'] },
  { id: 'egg', icon: 'egg', description: ['邀请好友，获得砸蛋机会', 'Invite friends to earn chances'] },
]
const level = ref(0)
const teamPage = ref(1)
const article = computed(() => articles.find((entry) => entry.id === route.value.id))
const remote = useRemote(() => [route.value.name, route.value.id, locale.value, route.value.name === 'team' ? level.value : 0, teamPage.value].join('|'), async () => {
  const query = { language: locale.value }
  switch (route.value.name) {
    case 'events': return api('activities/invite-tasks')
    case 'team': return api('team', { query: { level: level.value + 1, page: teamPage.value } })
    case 'agents': return api('activities/agent-contest')
    case 'egg': return api('activities/golden-egg')
    case 'help': return api('help/articles', { query })
    case 'article': return api(route.value.id === 'bep20' ? 'help/payout-address' : 'help/articles/' + encodeURIComponent(route.value.id), { query })
    default: return api('support/conversation', { query })
  }
})
const payload = remote.data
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
const rankLabels = { claimed: ['已领取', 'Claimed'], expired: ['已过期', 'Expired'], pending: ['待结算', 'Pending'], claimable: ['可领取', 'Available'], none: ['无奖金', 'No prize'] }
const countdown = computed(() => {
  const date = rankStatus.value === 'active' ? contest.value?.ends_at : rankStatus.value === 'upcoming' ? contest.value?.starts_at : contest.value?.next_starts_at
  const target = typeof date === 'number' ? date : Date.parse(date)
  if (!Number.isFinite(target)) return '—'
  const seconds = Math.max(0, Math.ceil((target - clock.value) / 1000))
  return [Math.floor(seconds / 3600), Math.floor(seconds % 3600 / 60), seconds % 60].map((part) => String(part).padStart(2, '0')).join(':')
})
const teamMembers = computed(() => {
  if (!live) return team[level.value]
  if (payload.value?.level !== level.value + 1 || payload.value?.pagination?.page !== teamPage.value) return []
  return payload.value.members.map((entry) => ({ phone: entry.phone, date: dateTime(Date.parse(entry.registered_at)), active: entry.active, total: entry.commission_cents }))
})
const teamCount = computed(() => live ? payload.value?.total_members ?? null : team.flat().length)
const teamAmount = computed(() => live ? payload.value?.claimable_cents ?? null : state.teamReward)
const taskCards = computed(() => tiers.map((task) => {
  if (live) return { ...task, ...payload.value?.[task.id] }
  const { step, count } = state.tasks[task.id]
  const tier = task.steps[step]
  return { ...task, position: step + 1, progress: count, target: tier?.[0], reward_cents: tier?.[1], status: !tier ? 'completed' : count >= tier[0] ? 'claimable' : 'in_progress' }
}))
const claimableTasks = computed(() => taskCards.value.filter(({ status }) => status === 'claimable').length)
const egg = computed(() => live ? payload.value?.round : { chances: state.egg.attempts, progress_cents: state.egg.progress, target_cents: state.egg.target })
const shareUrl = computed(() => live ? payload.value?.invite_url || inviteUrl.value : inviteUrl.value)
const hitting = ref(false)
const canShare = typeof navigator.share === 'function'
const eggResult = ref(null)
let eggTimer
let poll
const actionBusy = ref(false)
const actionError = ref('')
const identity = requestIdentity()
const supportIdentity = requestIdentity()
const chatRetry = ref(null)
const chatText = ref('')
const chatList = ref(null)
const viewportHeight = ref('')
const chatIntro = ['你好，我可以帮你了解出租、投资和资金操作。', 'Hi, I can help with rentals, investments and balance questions.']
const recentPrizes = [
  ['138****1234', 1000],
  ['139****2841', 930],
  ['136****7788', 950],
]
const prizeIndex = computed(() => Math.floor(clock.value / 5000) % recentPrizes.length)
const winner = computed(() => {
  if (!live) return recentPrizes[prizeIndex.value]
  const entries = payload.value?.recent_winners ?? []
  const row = entries[Math.floor(clock.value / 5000) % entries.length]
  return row ? [row.phone, row.credited_cents] : null
})
const visibleArticles = computed(() => live ? (payload.value ?? []).map((entry) => ({ id: entry.slug, title: entry.title.text })) : articles.map((entry) => ({ id: entry.id, title: local(entry.title) })))
const articleTitle = computed(() => live ? payload.value?.title?.text : article.value && local(article.value.title))
const articleBody = computed(() => live ? payload.value?.body?.text : article.value && local(article.value.body))
const supportName = computed(() => live ? payload.value?.name?.text || t('support') : t('support'))
const supportGreeting = computed(() => live ? payload.value?.greeting?.text || '' : local(chatIntro))
const supportAvatar = computed(() => live ? assetUrl(payload.value?.avatar_url) : '')
const messages = computed(() => live ? (payload.value?.messages ?? []).map((entry) => ({ id: entry.id, own: entry.role === 'member', text: entry.message, status: entry.state, requestId: entry.request_id })) :
  state.chat.map((entry, index) => ({ id: index, own: entry.own, text: entry.own ? entry.text : local(entry.text) })))

async function crush() {
  if (hitting.value || !egg.value?.chances) return
  actionError.value = ''
  hitting.value = true
  if (live) {
    const animation = new Promise((resolve) => { eggTimer = setTimeout(resolve, 480) })
    try {
      const body = { request_id: identity.get('egg') }
      const result = await api('activities/golden-egg/smash', { method: 'POST', body })
      await animation
      identity.reset()
      server.balance = result.balance_cents
      payload.value = { ...payload.value, round: result.round }
      eggResult.value = { reward: result.awarded_cents, progress: result.progress_cents, full: result.credited_cents > 0 }
      panel.value = 'eggResult'
      remote.reload()
    } catch (failure) { actionError.value = failure.message; await animation }
    finally { hitting.value = false }
    return
  }
  eggTimer = setTimeout(() => {
    eggResult.value = hitEgg()
    hitting.value = false
    if (eggResult.value) panel.value = 'eggResult'
  }, 480)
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

async function share() {
  if (!navigator.share) return
  try { await navigator.share({ title: t('brand'), url: shareUrl.value }) } catch (error) {
    if (error.name !== 'AbortError') notify(l('分享失败，请复制链接', 'Sharing failed. Copy the link instead.'))
  }
}

async function sendChat(retry = false) {
  const text = retry ? chatRetry.value?.text : chatText.value.trim()
  if (!text || actionBusy.value) return
  if (live) {
    const language = retry ? chatRetry.value.language : locale.value
    const requestId = retry ? chatRetry.value.id : supportIdentity.get({ text, language })
    actionBusy.value = true
    actionError.value = ''
    chatText.value = ''
    chatRetry.value = { text, language, id: requestId }
    try {
      const result = await api('support/messages', { method: 'POST', body: { message: text, language, request_id: requestId } })
      if (result.state === 'answered') { chatRetry.value = null; supportIdentity.reset() }
    } catch (failure) { actionError.value = failure.message }
    finally { await remote.reload(); actionBusy.value = false }
    return
  }
  state.chat.push({ own: true, text })
  chatText.value = ''
  const match = articles.find((entry) => entry.keywords.test(text))
  state.chat.push({ own: false, text: match?.body ?? ['暂时没有找到匹配的帮助文章，你可以在帮助中心浏览相关主题。', 'I could not find a matching article. You can browse topics in the Help Center.'] })
}

function updateHeight() {
  viewportHeight.value = window.visualViewport ? window.visualViewport.height + 'px' : ''
}

async function scrollChat() {
  await nextTick()
  if (chatList.value) chatList.value.scrollTop = chatList.value.scrollHeight
}
watch(() => messages.value.length, scrollChat)
watch(messages, (value) => {
  if (!chatRetry.value || !value.some((message) => message.requestId === chatRetry.value.id && message.status === 'answered')) return
  chatRetry.value = null
  actionError.value = ''
  supportIdentity.reset()
})

onMounted(() => {
  if (live && ['agents', 'egg', 'support', 'article', 'help'].includes(route.value.name)) poll = setInterval(() => moreRecent(), 12000)
  if (route.value.name !== 'support') return
  updateHeight()
  window.visualViewport?.addEventListener('resize', updateHeight)
  scrollChat()
})
onUnmounted(() => {
  clearTimeout(eggTimer)
  clearInterval(poll)
  window.visualViewport?.removeEventListener('resize', updateHeight)
})
function moreRecent() {
  if (!actionBusy.value && !hitting.value) remote.reload()
}
</script>

<template>
  <section class="page-stack" :class="{ 'events-hub': route.name === 'events', 'team-page': route.name === 'team' }">
    <LoadState v-if="live && !['events', 'team', 'support'].includes(route.name)" :busy="remote.busy.value && !payload" :error="remote.error.value" @retry="remote.reload" />
    <p v-if="actionError && !['events', 'team', 'support'].includes(route.name)" class="inline-message danger" role="alert">{{ actionError }}</p>
    <template v-if="route.name === 'events'">
      <h1 class="visually-hidden">{{ t('events') }}</h1>
      <nav class="events-promotions" :aria-label="l('活动入口', 'Promotions')">
        <button
          v-for="activity in activities"
          :key="activity.id"
          class="events-promotion"
          :class="{ 'events-promotion-featured': activity.id === 'agents' }"
          type="button"
          @click="go(activity.id)"
        >
          <span class="events-promotion-art"><AppIcon :name="activity.icon" /></span>
          <span class="events-promotion-copy">
            <strong>{{ t(activity.id) }}</strong>
            <span>{{ local(activity.description) }}</span>
          </span>
          <span class="events-promotion-arrow"><AppIcon name="chevron" /></span>
        </button>
      </nav>

      <section class="events-tasks" aria-labelledby="events-tasks-heading">
        <div class="events-tasks-header">
          <h2 id="events-tasks-heading">{{ l('邀请任务', 'Invite tasks') }}</h2>
          <span v-if="claimableTasks" class="events-task-status" data-status="claimable">
            {{ l(claimableTasks + ' 项可领取', claimableTasks + ' ready to claim') }}
          </span>
        </div>
        <LoadState v-if="live" :busy="remote.busy.value && !payload" :error="remote.error.value" @retry="remote.reload" />
        <p v-if="actionError" class="inline-message danger" role="alert">{{ actionError }}</p>
        <div v-if="!live || payload" class="events-task-grid">
          <article v-for="task in taskCards" :key="task.id" class="events-task" :data-status="task.status">
            <div class="events-task-header">
              <div>
                <h3>{{ local(task.name) }}</h3>
                <p>{{ local(task.rule) }}</p>
              </div>
              <strong v-if="task.target" class="events-task-reward">+{{ money(task.reward_cents) }}</strong>
            </div>

            <template v-if="task.target">
              <div class="events-task-progress">
                <div>
                  <span>{{ l('档位', 'Tier') }} {{ task.position }}</span>
                  <strong>{{ task.progress }} / {{ task.target }}</strong>
                </div>
                <progress :value="task.progress" :max="task.target" :aria-label="local(task.name)" />
              </div>
              <div class="events-task-action">
                <button v-if="task.status === 'claimable'" class="button button-primary" type="button" :disabled="actionBusy" @click="claim(task.id)">
                  {{ actionBusy ? l('领取中…', 'Claiming…') : l('领取奖励', 'Claim reward') }}
                </button>
                <span v-else class="events-task-status">{{ l('进行中', 'In progress') }}</span>
              </div>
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
      <h1 class="visually-hidden">{{ t('team') }}</h1>

      <article class="team-summary">
        <dl class="team-summary-metrics">
          <div class="team-commission">
            <dt>{{ l('可领取返佣', 'Available commission') }}</dt>
            <dd>{{ teamAmount === null ? '—' : money(teamAmount) }} <small v-if="teamAmount !== null">USD</small></dd>
          </div>
          <div class="team-count">
            <dt>{{ l('团队人数', 'Team members') }}</dt>
            <dd>{{ teamCount ?? '—' }}</dd>
          </div>
        </dl>
        <div class="team-summary-actions">
          <button class="button button-primary team-claim" type="button" :disabled="!teamAmount || actionBusy" @click="claim('team')">
            {{ actionBusy ? l('领取中…', 'Claiming…') : l('领取返佣', 'Claim commission') }}
          </button>
          <button class="text-button" type="button" @click="panel = 'team'">{{ l('团队说明', 'About commissions') }}</button>
        </div>
      </article>
      <p v-if="actionError" class="inline-message danger" role="alert">{{ actionError }}</p>

      <section class="team-directory" aria-labelledby="team-directory-heading">
        <h2 id="team-directory-heading">{{ l('团队成员', 'Team members') }}</h2>
        <div class="team-levels" role="group" :aria-label="l('团队层级', 'Team level')">
          <button
            v-for="(name, index) in [l('一级', 'Level 1'), l('二级', 'Level 2'), l('三级', 'Level 3')]"
            :key="index"
            type="button"
            :aria-pressed="level === index"
            @click="level = index; teamPage = 1"
          >{{ name }}</button>
        </div>
        <LoadState v-if="live" :busy="remote.busy.value" :error="remote.error.value" @retry="remote.reload" />
        <template v-if="!live || (payload && !remote.busy.value && !remote.error.value)">
          <p v-if="!teamMembers.length" class="empty-state">{{ l('本级暂无成员', 'No members on this level') }}</p>
          <ul v-else class="team-members">
            <li v-for="member in teamMembers" :key="member.phone" class="team-member">
              <span class="team-member-icon"><AppIcon name="user" /></span>
              <div class="team-member-details">
                <strong>{{ member.phone }}</strong>
                <time>{{ member.date }}</time>
              </div>
              <div class="team-member-commission">
                <strong>{{ money(member.total) }} <small>USD</small></strong>
                <span class="tag" :data-tone="member.active ? 'positive' : undefined">{{ member.active ? l('激活中', 'Active') : l('未激活', 'Inactive') }}</span>
              </div>
            </li>
          </ul>
        </template>
        <RecordPager v-if="live && payload?.level === level + 1 && payload.pagination" :page="teamPage" :total-pages="payload.pagination.last_page" :busy="remote.busy.value" @change="teamPage = $event" />
      </section>

      <DialogSheet v-if="panel === 'team'" :title="l('团队说明', 'About commissions')" @close="panel = ''">
        <p>{{ l('返佣以各级下级实际到账的出租租金和投资发放金额为基数，投资发放含本金。一次领取三个层级的可领取返佣。', 'Commission is based on rental payments and investment payouts received by members across the three levels. Investment payouts include principal. One claim collects all available levels.') }}</p>
      </DialogSheet>
    </template>
    <template v-else-if="route.name === 'agents'">
      <PageTitle :title="t('agents')" fallback="events" />
      <p v-if="live && payload && !contest" class="empty-state">{{ l('比赛暂未开放', 'No contest is available') }}</p>
      <template v-if="contest">
        <section class="panel-card detail-panel detail-contest" aria-labelledby="contest-heading">
          <div class="row-between"><h2 id="contest-heading">{{ l('本期概况', 'Current period') }}</h2><span class="tag">{{ contest.number }}</span></div>
          <dl class="detail-stat-grid detail-contest-headline">
            <div><dt>{{ l('奖金池', 'Prize pool') }}</dt><dd class="positive">{{ money(contest.prize_cents) }} USD</dd></div>
            <div><dt>{{ rankStatus === 'active' ? l('本期结束倒计时', 'Time until close') : l('距离下期开启', 'Time until next period') }}</dt><dd>{{ countdown }}</dd></div>
          </dl>
          <dl class="stats-list">
            <div v-for="[date, zh, en] in [[contest.starts_at, '本期开始', 'Starts'], [contest.ends_at, '本期结束', 'Ends'], [contest.next_starts_at, '下期开启', 'Next period']]" :key="zh"><dt>{{ l(zh, en) }}</dt><dd>{{ date ? dateTime(new Date(date)) : '—' }}</dd></div>
            <div><dt>{{ l('我的排名', 'My rank') }}</dt><dd>{{ myRank?.rank || l('未上榜', 'Unranked') }}</dd></div>
            <div v-if="myRank?.prize_cents"><dt>{{ l('本人奖金', 'My prize') }}</dt><dd>{{ money(myRank.prize_cents) }} USD · {{ rankLabels[myRank.claim_status] ? local(rankLabels[myRank.claim_status]) : '—' }}</dd></div>
          </dl>
          <button v-if="myRank?.claim_status === 'claimable'" class="button button-primary full" :disabled="actionBusy" @click="claim('contest')">{{ l('领取', 'Claim') }}</button>
          <button v-if="!live && rankStatus === 'active'" class="text-button" @click="state.rankEnds = Date.now()">{{ l('结束本地测试赛期', 'Close local test period') }}</button>
        </section>
        <p v-if="rankStatus === 'confirming'" class="inline-message">{{ l('排名确认中', 'Rankings are being confirmed') }}</p>
        <section v-if="scoreboard.podium.length && rankStatus !== 'confirming'" class="panel-card detail-panel detail-podium">
          <h2>{{ l('前三名', 'Top three') }}</h2>
          <div class="podium"><div v-for="entry in scoreboard.podium" :key="entry.rank">
            <AppIcon name="trophy" /><span>#{{ entry.rank }}</span><strong>{{ entry.phone || '—' }}</strong><strong class="positive">{{ money(entry.prize_cents) }}</strong>
          </div></div>
        </section>
        <section v-if="scoreboard.rankings.length && rankStatus !== 'confirming'" class="panel-card detail-panel detail-ranking">
          <h2>{{ rankStatus === 'active' ? l('实时排行榜', 'Live ranking') : l('最终排行榜', 'Final ranking') }}</h2>
          <ol class="info-list"><li v-for="entry in scoreboard.rankings" :key="entry.rank" class="row-between"><strong>#{{ entry.rank }} · {{ entry.phone }}</strong><span class="muted">{{ entry.activated_count ?? '—' }} {{ l('人', 'people') }}</span></li></ol>
          <p class="small muted">{{ l('前三名按 50% / 30% / 20% 分配奖金。', 'The top three receive 50%, 30% and 20% of the pool.') }}</p>
        </section>
      </template>
    </template>

    <template v-else-if="route.name === 'egg'">
      <PageTitle :title="t('egg')" fallback="events" />
      <p v-if="winner" class="inline-message">{{ winner[0] }} {{ l('获得', 'won') }} <span class="positive">{{ money(winner[1]) }}</span></p>
      <section v-if="egg" class="panel-card detail-panel egg-center detail-egg" :class="{ hitting }">
        <div class="egg-art"><AppIcon name="egg" class="egg-image" /><AppIcon name="hammer" class="egg-hammer" /></div>
        <dl class="detail-stat-grid">
          <div><dt>{{ l('本轮累计', 'Round total') }}</dt><dd class="positive">{{ money(egg.progress_cents) }} / {{ money(egg.target_cents) }} USD</dd></div>
          <div><dt>{{ l('剩余砸蛋机会', 'Attempts left') }}</dt><dd>{{ egg.chances }}</dd></div>
        </dl>
        <progress v-if="egg.target_cents > 0" class="progress" :value="egg.progress_cents" :max="egg.target_cents" :aria-label="l('本轮累计', 'Round total')" />
        <div class="action-row">
          <button class="button button-secondary" type="button" :disabled="!shareUrl" @click="panel = 'invite'">{{ l('邀请好友', 'Invite friends') }}</button>
          <button class="button button-primary" type="button" :disabled="!egg.chances || hitting" @click="crush">{{ hitting ? l('正在砸蛋…', 'Cracking…') : l('砸开', 'Crack the egg') }}</button>
        </div>
        <p class="small muted">{{ l('邀请好友加入，获得砸金蛋机会', 'Invite friends to earn more attempts') }}</p>
      </section>
      <DialogSheet v-if="panel === 'eggResult'" :title="eggResult.full ? l('本轮奖励已到账', 'Round reward credited') : l('砸蛋结果', 'Egg reward')" @close="panel = ''">
        <p>{{ l('本次获得', 'You earned') }} <strong class="positive">+{{ money(eggResult.reward) }} USD</strong></p>
        <p>{{ l('本轮累计', 'Round total') }} {{ money(eggResult.progress) }} USD</p>
        <button v-if="eggResult.full" class="button button-secondary full" @click="go('withdraw')">{{ t('withdraw') }}</button>
      </DialogSheet>
      <DialogSheet v-if="panel === 'invite'" :title="l('邀请好友', 'Invite friends')" @close="panel = ''">
        <p class="address">{{ shareUrl }}</p>
        <button class="button button-primary full" @click="copyText(shareUrl, l('邀请链接已复制', 'Invite link copied'))">{{ l('复制链接', 'Copy link') }}</button>
        <button v-if="canShare" class="button button-secondary full" @click="share">{{ l('分享链接', 'Share link') }}</button>
        <button v-if="!live" class="button button-secondary full" @click="state.egg.attempts++; panel = ''; notify(l('已添加本地测试好友，砸蛋机会 +1', 'Local test friend added. One attempt added.'))">{{ l('添加测试好友', 'Add test friend') }}</button>
      </DialogSheet>
    </template>

    <template v-else-if="route.name === 'help'">
      <PageTitle :title="t('help')" />
      <p v-if="live && payload && !visibleArticles.length" class="empty-state">{{ l('暂无帮助文章', 'No help articles') }}</p>
      <section v-if="visibleArticles.length" class="detail-panel detail-link-list">
        <button v-for="entry in visibleArticles" :key="entry.id" class="menu-link" type="button" @click="go('article', entry.id)">
          <span class="detail-icon"><AppIcon name="book" /></span><span>{{ entry.title }}</span><AppIcon name="chevron" />
        </button>
      </section>
    </template>
    <template v-else-if="route.name === 'article'">
      <PageTitle :title="articleTitle || t('help')" fallback="help" />
      <article v-if="articleBody" class="detail-document"><p class="content-copy">{{ articleBody }}</p></article>
      <p v-else-if="!live" class="empty-state">{{ l('文章不存在', 'Article not found') }}</p>
    </template>
    <template v-else>
      <section class="chat-layout detail-chat" :style="{ '--chat-viewport': viewportHeight }">
        <PageTitle :title="supportName"><span class="support-avatar"><img v-if="supportAvatar" class="app-icon" :src="supportAvatar" alt="" /><AppIcon v-else name="headset" /></span></PageTitle>
        <ul ref="chatList" class="chat-messages" aria-live="polite">
          <li v-if="live && (remote.busy.value && !payload || remote.error.value)"><LoadState :busy="remote.busy.value && !payload" :error="remote.error.value" @retry="remote.reload" /></li>
          <li v-if="supportGreeting">{{ supportGreeting }}</li>
          <li v-for="entry in messages" :key="entry.id" :class="{ own: entry.own }">{{ entry.text }}</li>
          <li v-if="actionError || chatRetry" class="small muted">{{ actionError || l('正在等待客服回复', 'Waiting for a reply') }}
            <button v-if="chatRetry && !actionBusy" class="text-button" @click="sendChat(true)">{{ l('重试', 'Retry') }}</button>
          </li>
        </ul>
        <form class="chat-form" @submit.prevent="sendChat()">
          <input v-model="chatText" :placeholder="l('输入你的问题', 'Enter your message')" :aria-label="l('输入你的问题', 'Enter your message')" maxlength="500" />
          <button class="button button-primary" :disabled="!chatText.trim() || actionBusy">{{ l('发送', 'Send') }}</button>
        </form>
      </section>
    </template>
  </section>
</template>

<style src="./events.css"></style>

<style src="./team.css"></style>
