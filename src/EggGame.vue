<script>
export const eggImpactMs = 500
export const eggSmashMs = 1040
</script>

<script setup>
import { computed, onBeforeUnmount, ref } from 'vue'
import AppIcon from './AppIcon.vue'
import { createEggCrackSound } from './egg-crack-sound.js'
import { demo } from './demo-platform.js'

const props = defineProps({
  round: { type: Object, required: true },
  winners: { type: Array, required: true },
  hitting: Boolean,
  smashing: Boolean,
  canInvite: Boolean,
  creditedCents: { type: Number, default: 0 },
  lastAward: { type: Number, default: null },
})
defineEmits(['smash', 'invite', 'withdraw'])

const { clock, l, money } = demo
const crackSound = createEggCrackSound()
const game = ref(null)
const eggShell = ref(null)
const totalAmount = ref(null)
const rewardFlight = ref(null)
const displayedRound = ref(null)
const shownProgress = computed(() => displayedRound.value?.progress ?? props.round.progress_cents)
const shownTarget = computed(() => displayedRound.value?.target ?? props.round.target_cents)
const barProgress = computed(() => displayedRound.value?.bar ?? shownProgress.value)
const remaining = computed(() => Math.max(0, shownTarget.value - shownProgress.value))
const tickerStarted = clock.value
const winner = computed(() => {
  if (!props.winners.length) return null
  const index = Math.max(0, Math.floor((clock.value - tickerStarted) / 4500))
  return props.winners[index % props.winners.length]
})

const flightMs = 1570
const countMs = 1380
const barMs = 2000
let frameId
let finishAnimation

function clearRewardVisuals() {
  cancelAnimationFrame(frameId)
  finishAnimation?.()
  finishAnimation = undefined
  rewardFlight.value = null
  displayedRound.value = null
}

function animateReward({ reward, progress, credited }, previous) {
  const bounds = game.value.getBoundingClientRect()
  const origin = eggShell.value.getBoundingClientRect()
  const destination = totalAmount.value.getBoundingClientRect()
  const x = origin.left + origin.width / 2
  const y = origin.top + origin.height / 2
  rewardFlight.value = {
    reward,
    style: {
      left: `${x - bounds.left - game.value.clientLeft}px`,
      top: `${y - bounds.top - game.value.clientTop}px`,
      '--flight-x': `${destination.left + destination.width / 2 - x}px`,
      '--flight-y': `${destination.top + destination.height / 2 - y}px`,
      '--flight-duration': `${flightMs}ms`,
    },
  }
  displayedRound.value = { progress: previous.progress_cents, target: previous.target_cents, bar: previous.progress_cents }

  return new Promise((resolve) => {
    finishAnimation = resolve
    const payoutHoldMs = credited > 0 ? 620 : 0
    let started
    let landedAt
    function render(time) {
      started ??= time
      if (time - started < flightMs) {
        frameId = requestAnimationFrame(render)
        return
      }
      if (landedAt === undefined) {
        landedAt = time
        rewardFlight.value = null
      }
      const elapsed = time - landedAt
      const countFraction = Math.min(1, elapsed / countMs)
      const counted = 1 - (1 - countFraction) ** 2
      displayedRound.value.progress = Math.round(previous.progress_cents + counted * (progress - previous.progress_cents))
      displayedRound.value.bar = Math.round(Math.min(1, elapsed / barMs) * progress)
      if (elapsed < barMs + payoutHoldMs) frameId = requestAnimationFrame(render)
      else {
        finishAnimation = undefined
        resolve()
      }
    }
    frameId = requestAnimationFrame(render)
  })
}

onBeforeUnmount(() => {
  clearRewardVisuals()
  crackSound.close()
})
defineExpose({ animateReward, clearRewardVisuals, prepareCrackSound: crackSound.prepare })
</script>

<template>
  <section ref="game" class="panel-card egg-game" :aria-label="l('砸金蛋', 'Golden egg')">
    <div v-if="winner" class="egg-news" aria-live="off">
      <AppIcon name="trophy" />
      <div class="egg-news-window">
        <Transition name="egg-winner">
          <p :key="winner.phone + '|' + winner.credited_cents" class="egg-news-entry">
            {{ l('{phone} 砸中 {amount}', '{phone} smashed an egg and won {amount}', { phone: winner.phone, amount: money(winner.credited_cents).replace(/\.00$/, '') }) }}
          </p>
        </Transition>
      </div>
    </div>

    <div class="egg-game-stage" :class="{ 'egg-smashing': smashing }" :style="{ '--egg-smash-duration': eggSmashMs + 'ms' }">
      <button ref="eggShell" class="egg-game-shell" type="button" :aria-label="hitting ? l('正在砸蛋…', 'Cracking…') : l('砸开金蛋', 'Smash the golden egg')"
        :aria-disabled="hitting || undefined" :aria-haspopup="!round.chances ? 'dialog' : undefined" @click="$emit('smash')">
        <AppIcon name="egg" class="egg-shell-intact" />
        <template v-if="smashing">
          <AppIcon name="egg" class="egg-shell-piece egg-shell-left" />
          <AppIcon name="egg" class="egg-shell-piece egg-shell-right" />
        </template>
      </button>
      <AppIcon name="hammer" class="egg-game-hammer" />
      <div v-if="smashing" class="egg-game-impact" aria-hidden="true"><i v-for="index in 8" :key="index" :style="{ '--ray': (index * 45) + 'deg' }"></i></div>
    </div>
    <span v-if="rewardFlight" class="egg-reward-flight" :style="rewardFlight.style" aria-hidden="true">+{{ money(rewardFlight.reward) }}</span>

    <section class="egg-funds" :aria-label="l('本轮奖励', 'Round rewards')">
      <p class="egg-funds-headline">
        <span>{{ l('还差', 'Still need') }}</span> <strong>{{ money(remaining) }}</strong> <span>{{ l('可提现', 'to cash out') }}</span>
      </p>
      <progress v-if="shownTarget > 0" class="egg-funds-progress" :value="barProgress" :max="shownTarget"
        :aria-label="l('当前累计金额', 'Current total')" />
      <dl class="egg-funds-details">
        <div><dt>{{ l('已累计', 'Total') }}</dt><dd ref="totalAmount">{{ money(shownProgress) }}</dd></div>
        <div><dt>{{ l('提现门槛', 'Payout threshold') }}</dt><dd>{{ money(shownTarget) }}</dd></div>
      </dl>
    </section>

    <p class="egg-award-status" role="status">{{ !creditedCents && lastAward != null ? l('本次获得', 'You earned') + ' +' + money(lastAward) : '' }}</p>
    <div v-if="creditedCents" class="egg-credit">
      <p role="status">{{ l('本轮奖励已到账', 'Round reward credited') }} <strong>+{{ money(creditedCents) }}</strong></p>
      <button class="text-button" type="button" @click="$emit('withdraw')">{{ demo.t('withdraw') }}</button>
    </div>

    <p class="egg-game-chances">{{ l('剩余机会', 'Attempts left') }} <strong>{{ round.chances }}</strong></p>
    <button class="button button-primary full" type="button" :disabled="!canInvite" @click="$emit('invite')">{{ l('邀请好友', 'Invite friends') }}</button>
    <p class="small muted egg-invite-copy">{{ l('每天免费砸一次', 'One free smash every day') }} · {{ l('邀请好友加入，获得砸金蛋机会', 'Invite friends to earn more attempts') }}</p>
  </section>
</template>

<style scoped>
.egg-funds { display: grid; gap: 9px; padding: 14px; border: 1px solid #d9b46850; border-radius: 15px; background: #0b281c; }
.egg-funds-headline { display: flex; flex-wrap: wrap; align-items: baseline; gap: 1px 5px; font-size: 15px; font-weight: 720; }
.egg-funds-headline strong { color: #ffcf78; font-size: clamp(23px, 7.2vw, 32px); line-height: 1.12; font-variant-numeric: tabular-nums; overflow-wrap: anywhere; }
.egg-funds-progress { display: block; appearance: none; width: 100%; height: 9px; border: 0; border-radius: 999px; background: #385345; }
.egg-funds-progress::-webkit-progress-bar { border-radius: 999px; background: #385345; }
.egg-funds-progress::-webkit-progress-value { border-radius: 999px; background: linear-gradient(90deg, #f39a54, #ffcf73); }
.egg-funds-progress::-moz-progress-bar { border-radius: 999px; background: linear-gradient(90deg, #f39a54, #ffcf73); }
.egg-funds-details { display: flex; flex-wrap: wrap; justify-content: space-between; gap: 4px 10px; margin: 0; color: var(--muted); font-size: 13px; }
.egg-funds-details > div { display: flex; flex-wrap: wrap; align-items: baseline; gap: 1px 4px; }
.egg-funds-details dd { margin: 0; color: var(--neon-ink); font-variant-numeric: tabular-nums; overflow-wrap: anywhere; }
.egg-game { position: relative; display: grid; gap: 10px; background: linear-gradient(155deg, #174332, #0b251b); }
.egg-news { display: grid; grid-template-columns: 22px minmax(0, 1fr); align-items: center; gap: 7px; min-height: 44px; padding-inline: 9px; border: 1px solid var(--line); border-radius: 11px; background: var(--secondary-surface); }
.egg-news .app-icon { width: 20px; height: 20px; }
.egg-news-window { display: grid; overflow: hidden; font-size: 13px; font-weight: 650; }
.egg-news-entry { grid-area: 1 / 1; min-width: 0; overflow-wrap: anywhere; }
.egg-winner-enter-active, .egg-winner-leave-active { transition: transform .42s ease, opacity .36s ease; }
.egg-winner-enter-from { transform: translateY(100%); opacity: 0; }
.egg-winner-leave-to { transform: translateY(-100%); opacity: 0; }
.egg-game-stage { position: relative; isolation: isolate; height: clamp(268px, 83vw, 388px); overflow: hidden; border-radius: 13px; background: #0d3121 url('./assets/egg-stage-emerald.webp') center bottom / cover no-repeat; }
.egg-game-stage .app-icon { position: absolute; width: 100%; height: 100%; object-fit: contain; }
.egg-game-shell { position: absolute; width: min(79%, 330px); aspect-ratio: 1; left: 50%; bottom: 11%; transform: translateX(-50%); padding: 0; border-radius: 47%; background: transparent; cursor: pointer; }
.egg-game-shell:focus-visible { outline: 2px solid #ffe396; outline-offset: -2px; }
.egg-game-shell .app-icon { inset: 0; pointer-events: none; }
.egg-game-stage .egg-game-hammer { z-index: 2; top: 14%; left: 61%; width: min(35%, 135px); height: auto; transform-origin: 21% 80%; transform: rotate(13deg); pointer-events: none; }
.egg-shell-left { clip-path: polygon(0 0, 54% 0, 45% 30%, 54% 41%, 43% 52%, 57% 62%, 46% 73%, 51% 100%, 0 100%); --direction: -1; }
.egg-shell-right { clip-path: polygon(54% 0, 100% 0, 100% 100%, 51% 100%, 46% 73%, 57% 62%, 43% 52%, 54% 41%, 45% 30%); --direction: 1; }
.egg-game-impact { position: absolute; z-index: 1; inset: 51% auto auto 50%; pointer-events: none; }
.egg-game-impact i { position: absolute; width: 9px; height: 19px; border-radius: 3px; background: #ffcf64; box-shadow: 0 0 12px #ffcb58b0; opacity: 0; transform: rotate(var(--ray)); }
.egg-smashing .egg-game-hammer { animation: egg-hammer-strike var(--egg-smash-duration) ease both; }
.egg-smashing .egg-shell-intact { animation: egg-intact var(--egg-smash-duration) steps(1) both; }
.egg-shell-piece { animation: egg-shell-break var(--egg-smash-duration) ease-out both; }
.egg-game-impact i { animation: egg-spark var(--egg-smash-duration) ease-out both; }
.egg-reward-flight { position: absolute; z-index: 3; pointer-events: none; color: #ffe492; font-size: clamp(30px, 11vw, 49px); font-weight: 850; font-variant-numeric: tabular-nums; line-height: 1; text-shadow: 0 2px 9px #241600, 0 0 15px #f8ae36a6; white-space: nowrap; animation: egg-reward-float var(--flight-duration) ease-in-out both; }
@keyframes egg-reward-float {
  0% { opacity: 0; transform: translate(-50%, -50%) scale(.72); }
  12%, 48% { opacity: 1; transform: translate(-50%, -50%) scale(1); }
  94% { opacity: .95; transform: translate(calc(-50% + var(--flight-x)), calc(-50% + var(--flight-y))) scale(.58); }
  100% { opacity: 0; transform: translate(calc(-50% + var(--flight-x)), calc(-50% + var(--flight-y))) scale(.52); }
}
@keyframes egg-hammer-strike {
  0% { transform: rotate(13deg); }
  28% { transform: translate(13%, -9%) rotate(42deg); }
  45% { transform: translate(-35%, 38%) rotate(-42deg); }
  65%, 100% { transform: translate(5%, -6%) rotate(22deg); }
}
@keyframes egg-intact { 0% { opacity: 1; } 46%, 100% { opacity: 0; } }
@keyframes egg-shell-break {
  0%, 45% { opacity: 0; transform: none; }
  46% { opacity: 1; transform: none; }
  72% { transform: translate(calc(var(--direction) * 18%), -10%) rotate(calc(var(--direction) * 17deg)); }
  100% { opacity: 1; transform: translate(calc(var(--direction) * 26%), 9%) rotate(calc(var(--direction) * 25deg)); }
}
@keyframes egg-spark {
  0%, 45% { opacity: 0; transform: rotate(var(--ray)) translateY(-12px) scale(.5); }
  49% { opacity: 1; }
  88%, 100% { opacity: 0; transform: rotate(var(--ray)) translateY(-83px) scale(.25); }
}
.egg-game-chances { text-align: center; color: var(--muted); font-size: 13px; }
.egg-game-chances strong { color: var(--neon-ink); font-variant-numeric: tabular-nums; }
.egg-credit { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 0 8px; padding-inline: 10px; border: 1px solid var(--line); border-radius: 9px; background: var(--secondary-surface); font-size: 13px; }
.egg-credit strong { color: var(--accent-text); }
.egg-award-status { position: absolute; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%); white-space: nowrap; }
.egg-invite-copy { text-align: center; }
@media (prefers-reduced-motion: reduce) {
  .egg-winner-enter-active, .egg-winner-leave-active { transition: none; }
  .egg-smashing .egg-game-hammer, .egg-smashing .egg-shell-intact, .egg-shell-piece, .egg-game-impact i { animation: none; }
  .egg-shell-piece, .egg-game-impact { display: none; }
  .egg-award-status:not(:empty) { position: static; width: auto; height: auto; clip-path: none; white-space: normal; color: var(--accent-text); text-align: center; font-size: 13px; }
}
</style>
