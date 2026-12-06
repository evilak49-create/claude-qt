<script setup>
import { computed } from 'vue'
import AppIcon from './AppIcon.vue'
import EmptyState from './EmptyState.vue'
import { singaporeDate } from './business-rules.js'
import { demo } from './demo-platform.js'

const props = defineProps({
  contest: { type: Object, required: true },
  status: String,
  myRank: Object,
  podium: { type: Array, required: true },
  rankings: { type: Array, required: true },
  busy: Boolean,
  localDemo: Boolean,
})
defineEmits(['claim', 'close-demo', 'empty-action', 'invite'])

const { l, local, money, clock } = demo
const phaseLabels = {
  upcoming: ['未开始', 'Upcoming'], active: ['进行中', 'Live'], confirming: ['排名确认中', 'Rankings being confirmed'],
  settled: ['已结算', 'Settled'], closed: ['已结束', 'Ended'],
}
const claimLabels = {
  claimed: ['已领取', 'Claimed'], expired: ['已过期', 'Expired'], pending: ['待结算', 'Pending settlement'],
  claimable: ['可领取', 'Available to claim'], none: ['无奖金', 'No prize'],
}
const countdownLabels = {
  upcoming: ['距离本期开始', 'Starts in'], active: ['距离本期结束', 'Ends in'],
  confirming: ['距离下期开启', 'Next period starts in'], settled: ['距离下期开启', 'Next period starts in'],
}
const countdown = computed(() => {
  if (!countdownLabels[props.status]) return []
  const date = props.status === 'active' ? props.contest.ends_at
    : props.status === 'upcoming' ? props.contest.starts_at : props.contest.next_starts_at
  const target = new Date(date ?? NaN).getTime()
  if (!Number.isFinite(target)) return []
  const seconds = Math.max(0, Math.ceil((target - clock.value) / 1000))
  return [
    [Math.floor(seconds / 86400), '天', 'd'],
    [Math.floor(seconds / 3600) % 24, '时', 'h'],
    [Math.floor(seconds / 60) % 60, '分', 'm'],
    [seconds % 60, '秒', 's'],
  ]
})
function contestDate(value) {
  const date = new Date(value ?? NaN)
  return Number.isFinite(date.getTime()) ? singaporeDate(date).replaceAll('-', '/') : ''
}
const currentPeriod = computed(() => [contestDate(props.contest.starts_at), contestDate(props.contest.ends_at)]
  .filter(Boolean).join('-') || '—')
const nextPeriod = computed(() => contestDate(props.contest.next_starts_at) || '—')
const activationsToLead = computed(() => {
  if (props.status !== 'active' || props.myRank?.rank === 1) return 0
  const leaderCount = props.podium.find((entry) => entry.rank === 1)?.activated_count ?? 0
  return Math.max(1, leaderCount - (props.myRank?.activated_count ?? 0) + 1)
})
const showFinal = computed(() => ['settled', 'closed'].includes(props.status))
</script>

<template>
  <section class="contest-hero" aria-labelledby="contest-pool-heading">
    <div class="contest-hero-heading">
      <h2 id="contest-pool-heading">{{ contest.number != null && contest.number !== ''
        ? l('第{number}期奖金池', 'Period {number} prize pool', { number: contest.number })
        : l('本期奖金池', 'Prize pool') }}</h2>
      <span v-if="phaseLabels[status]" class="contest-phase" :class="{ 'contest-live-indicator': status === 'active' }">{{ local(phaseLabels[status]) }}</span>
    </div>
    <p class="contest-pool">{{ money(contest.prize_cents) }} <small>USD</small></p>
    <div v-if="countdown.length" class="contest-timing">
      <p id="contest-timer-heading">{{ local(countdownLabels[status]) }}</p>
      <div class="contest-clock" role="timer" aria-labelledby="contest-timer-heading">
        <div v-for="[value, zh, en] in countdown" :key="en">
          <strong>{{ String(value).padStart(2, '0') }}</strong><span>{{ l(zh, en) }}</span>
        </div>
      </div>
    </div>
  </section>

  <dl class="contest-periods">
    <div><dt>{{ l('本期时间', 'Current period') }}</dt><dd>{{ currentPeriod }}</dd></div>
    <div><dt>{{ l('下期时间', 'Next period') }}</dt><dd>{{ nextPeriod }}</dd></div>
  </dl>

  <section class="panel-card contest-personal" aria-labelledby="contest-my-rank">
    <div class="contest-personal-row">
      <span class="contest-rank" dir="ltr">{{ myRank?.rank ? '#' + myRank.rank : '—' }}</span>
      <div class="contest-personal-details">
        <h2 id="contest-my-rank">{{ l('我的排名', 'My rank') }}</h2>
        <p v-if="myRank?.activated_count != null" class="contest-personal-activations">
          {{ l('有效激活', 'Activations') }} <span><b>{{ myRank.activated_count }}</b> {{ l('人', 'people') }}</span>
        </p>
        <p v-else class="contest-personal-activations">{{ myRank?.rank ? '—' : l('未上榜', 'Unranked') }}</p>
      </div>
      <div class="contest-prize">
        <strong v-if="myRank?.prize_cents" dir="ltr">{{ money(myRank.prize_cents) }} <small>USD</small></strong>
        <p class="muted small">
          {{ myRank?.prize_cents ? l('本人奖金', 'My prize') : l('本期无奖金', 'No prize this period') }}<template
            v-if="myRank?.prize_cents && claimLabels[myRank.claim_status]"
          > · {{ local(claimLabels[myRank.claim_status]) }}</template>
        </p>
      </div>
    </div>
    <div v-if="activationsToLead" class="contest-rank-goal">
      <span>{{ l('再邀请{count}名出租账号，即可获得第一名', 'To take first place, get {count} more qualified rental account activations.', { count: activationsToLead }) }}</span>
      <button class="contest-invite" type="button" @click="$emit('invite')">
        {{ l('去邀请', 'Invite') }} <AppIcon name="chevron" aria-hidden="true" />
      </button>
    </div>
    <button v-if="myRank?.claim_status === 'claimable'" class="button button-primary contest-claim" type="button" :disabled="busy" @click="$emit('claim')">
      {{ busy ? l('领取中…', 'Claiming…') : l('领取', 'Claim') }}
    </button>
    <button v-if="localDemo && status === 'active'" class="text-button contest-claim" type="button" @click="$emit('close-demo')">{{ l('结束本地测试赛期', 'Close local test period') }}</button>
  </section>

  <p v-if="status === 'confirming'" class="inline-message" role="status">{{ l('排名确认中', 'Rankings are being confirmed') }}</p>
  <template v-else>
    <section v-if="podium.some((entry) => entry.phone)" class="contest-podium-section" aria-labelledby="contest-podium-heading">
      <h2 id="contest-podium-heading">{{ l('前三名', 'Top three') }}</h2>
      <ol class="contest-podium">
        <li v-for="entry in podium" :key="entry.rank" :data-rank="entry.rank">
          <AppIcon name="trophy" class="contest-trophy" />
          <strong class="contest-entrant">{{ entry.phone || l('空缺', 'Vacant') }}</strong>
          <span class="muted small">{{ entry.activated_count ?? '—' }} {{ l('人', 'people') }}</span>
          <div class="contest-podium-step">
            <strong>{{ entry.rank }}</strong>
            <span>{{ money(entry.prize_cents) }}</span>
          </div>
        </li>
      </ol>
    </section>

    <section class="panel-card contest-ranking" aria-labelledby="contest-ranking-heading">
      <h2 id="contest-ranking-heading">{{ showFinal ? l('最终排行榜', 'Final ranking') : l('实时排行榜', 'Live ranking') }}</h2>
      <div v-if="rankings.length" class="contest-ranking-columns" aria-hidden="true">
        <span>{{ l('排名', 'Rank') }}</span><span>{{ l('参赛账号', 'Participant') }}</span><span>{{ l('有效激活', 'Activations') }}</span>
      </div>
      <ol v-if="rankings.length" class="contest-ranking-list">
        <li v-for="entry in rankings" :key="entry.rank" :class="{ 'contest-own-row': entry.rank === myRank?.rank }">
          <span class="contest-position">{{ entry.rank }}</span>
          <strong>{{ entry.phone || '—' }}</strong>
          <span class="contest-activations">{{ entry.activated_count ?? '—' }} {{ l('人', 'people') }}</span>
        </li>
      </ol>
      <EmptyState v-else :message="l('暂无人上榜', 'No one ranked yet')"
        :action-label="status === 'active' ? l('邀请好友', 'Invite friends') : l('返回活动页', 'Back to activities')" @action="$emit('empty-action')" />
    </section>
  </template>

</template>

<style scoped>
.contest-hero { padding: 17px; border-radius: 20px; background: linear-gradient(145deg, #e1fa9a, #b0e736); color: #182007; }
.contest-hero-heading { display: flex; align-items: center; justify-content: space-between; flex-wrap: wrap; gap: 6px; }
.contest-hero-heading h2 { min-width: 0; font-size: 14px; font-weight: 650; overflow-wrap: anywhere; }
.contest-phase { padding: 3px 9px; border: 1px solid #486124; border-radius: 999px; font-size: 12px; }
.contest-pool { margin-block: 4px 11px; font-size: clamp(28px, 10vw, 42px); font-weight: 820; line-height: 1.15; letter-spacing: -.03em; overflow-wrap: anywhere; }
.contest-pool small { font-size: 12px; letter-spacing: 0; }
.contest-timing > p { margin-bottom: 6px; color: #304316; font-size: 13px; }
.contest-clock { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 6px; }
.contest-clock > div { display: flex; min-width: 0; align-items: baseline; justify-content: center; flex-wrap: wrap; gap: 2px 4px; padding: 6px 2px; border-radius: 10px; background: #253416; color: #f6ffe7; }
.contest-clock strong { font-size: clamp(16px, 6vw, 24px); line-height: 1.2; font-variant-numeric: tabular-nums; overflow-wrap: anywhere; }
.contest-clock span { font-size: 11px; }
.contest-periods { display: grid; gap: 6px; margin: 0; padding-inline: 2px; font-size: 13px; }
.contest-periods > div { display: flex; flex-wrap: wrap; align-items: baseline; justify-content: space-between; gap: 2px 10px; }
.contest-periods dt { color: var(--muted); }
.contest-periods dd { margin: 0; font-weight: 650; font-variant-numeric: tabular-nums; }
.contest-personal { display: grid; gap: 12px; border-color: color-mix(in srgb, var(--accent-text) 25%, var(--neon-card-line)); }
.contest-personal-row { display: grid; grid-template-columns: auto minmax(0, 1fr) minmax(0, 39%); align-items: center; gap: 8px; }
.contest-personal h2 { margin: 0; color: var(--muted); font-size: 12px; font-weight: 600; }
.contest-rank {
  display: grid;
  place-items: center;
  min-inline-size: 52px;
  min-block-size: 52px;
  padding: 4px;
  border-radius: 15px;
  background: var(--selected-surface);
  color: var(--accent-text);
  font-size: 22px;
  font-weight: 800;
}
.contest-personal-activations { margin-block-start: 2px; font-size: 14px; font-weight: 650; overflow-wrap: anywhere; }
.contest-personal-activations span { white-space: nowrap; }
.contest-rank, .contest-personal-activations b, .contest-prize strong { font-variant-numeric: tabular-nums; }
.contest-prize { min-width: 0; text-align: end; overflow-wrap: anywhere; }
.contest-prize strong { display: block; color: var(--pending); font-size: clamp(17px, 4.8vw, 20px); font-weight: 780; line-height: 1.18; }
.contest-prize strong small { font-size: 10px; }
.contest-prize p { margin-block-start: 3px; font-size: 11px; }
.contest-rank-goal {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  padding-inline: 10px;
  border-radius: 12px;
  background: var(--selected-surface);
  font-size: 13px;
}
.contest-rank-goal > span { min-inline-size: 0; padding-block: 8px; overflow-wrap: anywhere; }
.contest-invite {
  display: inline-flex;
  flex: none;
  align-items: center;
  gap: 2px;
  min-block-size: 44px;
  padding-inline: 2px;
  border: 0;
  background: transparent;
  color: var(--accent-text);
  font-size: 13px;
  font-weight: 700;
}
.contest-invite .app-icon { width: 14px; height: 14px; filter: var(--control-icon-filter); }
.contest-podium-section h2 { font-size: 17px; }
.contest-podium { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); align-items: end; gap: 9px; margin: 10px 0 0; padding: 0; list-style: none; }
.contest-podium li { display: grid; min-width: 0; justify-items: center; gap: 3px; text-align: center; }
.contest-podium li[data-rank="1"] { order: 2; --step-size: 114px; --medal-top: #ffe18a; --medal-bottom: #e3a017; --medal-ink: #341e04; }
.contest-podium li[data-rank="2"] { order: 1; --step-size: 90px; --medal-top: #e7eef4; --medal-bottom: #a3b3c3; --medal-ink: #162638; }
.contest-podium li[data-rank="3"] { order: 3; --step-size: 72px; --medal-top: #f3b791; --medal-bottom: #c47b50; --medal-ink: #32170e; }
.contest-trophy { width: 28px; height: 28px; }
.contest-podium li[data-rank="1"] .contest-trophy { width: 38px; height: 38px; }
.contest-podium li[data-rank="2"] .contest-trophy { filter: grayscale(1) brightness(1.28) contrast(.9); }
.contest-podium li[data-rank="3"] .contest-trophy { filter: hue-rotate(-20deg) saturate(.72) brightness(.9); }
.contest-entrant { max-width: 100%; font-size: 13px; overflow-wrap: anywhere; }
.contest-podium-step { display: grid; min-height: var(--step-size); width: 100%; align-content: center; gap: 3px; margin-top: 6px; padding: 5px; border-radius: 16px 16px 0 0; background: linear-gradient(160deg, var(--medal-top), var(--medal-bottom)); color: var(--medal-ink); overflow-wrap: anywhere; }
.contest-podium-step strong { font-size: clamp(27px, 7.8vw, 35px); line-height: 1.05; }
.contest-podium-step span { font-size: 14px; font-weight: 730; font-variant-numeric: tabular-nums; }
.contest-ranking-list { margin: 0; padding: 0; list-style: none; }
.contest-ranking-columns, .contest-ranking-list li { display: grid; grid-template-columns: 32px minmax(0, 1fr) minmax(68px, auto); align-items: center; gap: 8px; padding-inline: 4px; font-size: 13px; }
.contest-ranking-columns { color: var(--muted); font-size: 11px; }
.contest-ranking-columns > :last-child, .contest-activations { text-align: end; }
.contest-ranking-list li { min-height: 48px; }
.contest-ranking-list li + li { border-top: 1px solid var(--line); }
.contest-ranking-list li strong { overflow-wrap: anywhere; }
.contest-position { display: grid; min-width: 28px; min-height: 28px; place-items: center; padding: 0 4px; border-radius: 8px; background: var(--subtle); }
.contest-activations { color: var(--muted); }
.contest-ranking-list .contest-own-row { border-radius: 7px; background: var(--selected-surface); }
</style>
