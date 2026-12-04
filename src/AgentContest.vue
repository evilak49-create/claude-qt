<script setup>
import { computed } from 'vue'
import AppIcon from './AppIcon.vue'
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
defineEmits(['claim', 'close-demo'])

const { l, local, money, dateTime, clock } = demo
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
const schedule = computed(() => [
  [props.contest.starts_at, '本期开始', 'Starts'],
  [props.contest.ends_at, '本期结束', 'Ends'],
  [props.contest.next_starts_at, '下期开启', 'Next period'],
])
const showFinal = computed(() => ['settled', 'closed'].includes(props.status))
</script>

<template>
  <section class="contest-hero" aria-labelledby="contest-pool-heading">
    <div class="contest-hero-heading">
      <h2 id="contest-pool-heading">{{ l('本期奖金池', 'Prize pool') }}</h2>
      <span v-if="phaseLabels[status]" class="contest-phase">{{ local(phaseLabels[status]) }}</span>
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

  <section class="panel-card contest-personal" aria-labelledby="contest-my-rank">
    <div>
      <h2 id="contest-my-rank">{{ l('我的排名', 'My rank') }}</h2>
      <p class="contest-rank">{{ myRank?.rank ? '#' + myRank.rank : l('未上榜', 'Unranked') }}</p>
    </div>
    <div v-if="myRank?.prize_cents" class="contest-prize">
      <p class="muted small">{{ l('本人奖金', 'My prize') }}</p>
      <strong>{{ money(myRank.prize_cents) }} USD</strong>
      <p v-if="claimLabels[myRank.claim_status]" class="muted small">{{ local(claimLabels[myRank.claim_status]) }}</p>
    </div>
    <p v-else class="muted small contest-prize">{{ myRank ? l('本期无奖金', 'No prize this period') : l('邀请好友激活出租账号，参与排名', 'Invite friends to activate rental accounts and compete') }}</p>
    <button v-if="myRank?.claim_status === 'claimable'" class="button button-primary contest-claim" type="button" :disabled="busy" @click="$emit('claim')">
      {{ busy ? l('领取中…', 'Claiming…') : l('领取', 'Claim') }}
    </button>
  </section>

  <p v-if="status === 'confirming'" class="inline-message" role="status">{{ l('排名确认中', 'Rankings are being confirmed') }}</p>
  <template v-else>
    <section v-if="podium.length" class="contest-podium-section" aria-labelledby="contest-podium-heading">
      <h2 id="contest-podium-heading">{{ l('前三名', 'Top three') }}</h2>
      <ol class="contest-podium">
        <li v-for="entry in podium" :key="entry.rank" :data-rank="entry.rank">
          <AppIcon name="trophy" class="contest-trophy" />
          <strong class="contest-entrant">{{ entry.phone || l('空缺', 'Vacant') }}</strong>
          <span class="muted small">{{ entry.activated_count ?? '—' }} {{ l('人', 'people') }}</span>
          <div class="contest-podium-step">
            <strong>#{{ entry.rank }}</strong>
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
      <p v-else class="muted small">{{ l('暂无人上榜', 'No one ranked yet') }}</p>
    </section>
  </template>

  <section class="panel-card contest-schedule" aria-labelledby="contest-schedule-heading">
    <h2 id="contest-schedule-heading">{{ l('本期安排与规则', 'Schedule and rules') }}</h2>
    <dl class="stats-list">
      <div v-if="contest.number != null"><dt>{{ l('赛期', 'Period') }}</dt><dd>{{ contest.number }}</dd></div>
      <div v-for="[date, zh, en] in schedule" :key="en">
        <dt>{{ l(zh, en) }}</dt><dd>{{ date ? dateTime(new Date(date)) : '—' }}</dd>
      </div>
    </dl>
    <p class="muted small">{{ l('按本期邀请的有效激活人数排名。', 'Ranking is based on eligible activations from your referrals this period.') }}</p>
    <p class="muted small">{{ l('前三名按 50% / 30% / 20% 分配奖金。', 'The top three receive 50%, 30% and 20% of the pool.') }}</p>
    <button v-if="localDemo && status === 'active'" class="text-button" type="button" @click="$emit('close-demo')">{{ l('结束本地测试赛期', 'Close local test period') }}</button>
  </section>
</template>

<style scoped>
.contest-hero { padding: 17px; border-radius: 20px; background: linear-gradient(145deg, #e1fa9a, #b0e736); color: #182007; }
.contest-hero-heading { display: flex; align-items: center; justify-content: space-between; flex-wrap: wrap; gap: 6px; }
.contest-hero-heading h2 { font-size: 14px; font-weight: 650; }
.contest-phase { padding: 3px 9px; border: 1px solid #486124; border-radius: 999px; font-size: 12px; }
.contest-pool { margin-block: 4px 11px; font-size: clamp(28px, 10vw, 42px); font-weight: 820; line-height: 1.15; letter-spacing: -.03em; overflow-wrap: anywhere; }
.contest-pool small { font-size: 12px; letter-spacing: 0; }
.contest-timing > p { margin-bottom: 6px; color: #304316; font-size: 13px; }
.contest-clock { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 6px; }
.contest-clock > div { display: flex; min-width: 0; align-items: baseline; justify-content: center; flex-wrap: wrap; gap: 2px 4px; padding: 6px 2px; border-radius: 10px; background: #253416; color: #f6ffe7; }
.contest-clock strong { font-size: clamp(16px, 6vw, 24px); line-height: 1.2; font-variant-numeric: tabular-nums; overflow-wrap: anywhere; }
.contest-clock span { font-size: 11px; }
.contest-personal { display: grid; grid-template-columns: minmax(0, .9fr) minmax(0, 1.1fr); align-items: center; gap: 8px; }
.contest-personal h2 { margin: 0; color: var(--muted); font-size: 13px; }
.contest-rank { color: var(--accent-text); font-size: clamp(20px, 7vw, 28px); font-weight: 760; line-height: 1.2; }
.contest-prize { min-width: 0; text-align: end; overflow-wrap: anywhere; }
.contest-claim { grid-column: 1 / -1; }
.contest-podium-section h2 { font-size: 17px; }
.contest-podium { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); align-items: end; gap: 8px; margin: 8px 0 0; padding: 0; list-style: none; }
.contest-podium li { display: grid; min-width: 0; justify-items: center; gap: 2px; text-align: center; }
.contest-podium li[data-rank="1"] { order: 2; --step-size: 90px; --medal: #c99842; }
.contest-podium li[data-rank="2"] { order: 1; --step-size: 70px; --medal: #849899; }
.contest-podium li[data-rank="3"] { order: 3; --step-size: 56px; --medal: #ae795b; }
.contest-trophy { width: 28px; height: 28px; }
.contest-podium li[data-rank="1"] .contest-trophy { width: 34px; height: 34px; }
.contest-entrant { max-width: 100%; font-size: 13px; overflow-wrap: anywhere; }
.contest-podium-step { display: grid; min-height: var(--step-size); width: 100%; align-content: center; gap: 2px; margin-top: 4px; padding: 4px; border: 1px solid var(--line); border-bottom: 3px solid var(--medal); border-radius: 11px 11px 4px 4px; background: var(--surface); overflow-wrap: anywhere; }
.contest-podium-step strong { font-size: 22px; line-height: 1.12; }
.contest-podium-step span { font-size: 13px; font-weight: 650; font-variant-numeric: tabular-nums; }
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
