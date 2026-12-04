<script setup>
import { ref } from 'vue'
import DialogSheet from './DialogSheet.vue'
import { singaporeDate } from './business-rules.js'
import { demo } from './demo-platform.js'

const props = defineProps({ range: { type: Object, required: true }, customLabel: String, monthPresets: Boolean })
const emit = defineEmits(['close', 'apply'])
const { l } = demo
const today = singaporeDate()
const offset = (days) => new Date(Date.parse(today + 'T00:00:00Z') + days * 86_400_000).toISOString().slice(0, 10)
const monthStart = today.slice(0, 7) + '-01'
const lastMonthEnd = new Date(Date.parse(monthStart + 'T00:00:00Z') - 86_400_000).toISOString().slice(0, 10)
const presets = [
  ['all', l('全部时间', 'All time'), '', ''],
  ['today', l('今天', 'Today'), today, today],
  ...(!props.monthPresets ? [['yesterday', l('昨天', 'Yesterday'), offset(-1), offset(-1)]] : []),
  ['7', l('近 7 天', 'Last 7 days'), offset(-6), today],
  ['30', l('近 30 天', 'Last 30 days'), offset(-29), today],
  ['month', l('本月', 'This month'), monthStart, today],
  ...(props.monthPresets ? [['last', l('上月', 'Last month'), lastMonthEnd.slice(0, 7) + '-01', lastMonthEnd]] : []),
]
const preset = ref(props.range.key)
const from = ref(props.range.from)
const to = ref(props.range.to)
const error = ref('')

function select([key, , start, end]) {
  preset.value = key
  from.value = start
  to.value = end
  error.value = ''
}

function editDates() {
  preset.value = 'custom'
  error.value = ''
}

function apply() {
  if (preset.value !== 'all' && (!from.value || !to.value)) {
    error.value = l('请选择开始和结束日期。', 'Choose a start and end date.')
    return
  }
  if (from.value > to.value || to.value > today) {
    error.value = l('请确认开始日期、结束日期的顺序，结束日期不能晚于今天。', 'Check the date order. The end date cannot be after today.')
    return
  }
  emit('apply', { key: preset.value, from: from.value, to: to.value })
}
</script>

<template>
  <DialogSheet class="ledger-range-sheet" :title="l('时间筛选', 'Filter by date')" @close="emit('close')">
    <form class="ledger-range-form" @submit.prevent="apply">
      <div class="ledger-range-heading">
        <h3>{{ l('快捷选择', 'Quick selection') }}</h3>
        <button type="button" class="text-button" @click="select(presets[0])">{{ l('重置', 'Reset') }}</button>
      </div>
      <div class="ledger-range-presets" role="group" :aria-label="l('快捷选择', 'Quick selection')">
        <button v-for="option in presets" :key="option[0]" type="button" :aria-pressed="preset === option[0]" @click="select(option)">{{ option[1] }}</button>
      </div>
      <h3 v-if="!monthPresets">{{ customLabel || l('自定义日期', 'Custom dates') }}</h3>
      <div v-if="!monthPresets" class="ledger-range-dates">
        <input v-model="from" type="date" :max="today" :aria-label="l('开始日期', 'Start date')" @input="editDates" />
        <span>{{ l('至', 'to') }}</span>
        <input v-model="to" type="date" :max="today" :aria-label="l('结束日期', 'End date')" @input="editDates" />
      </div>
      <p v-if="error" class="danger" role="alert">{{ error }}</p>
      <button class="button button-primary full" type="submit">{{ l('确定', 'Apply') }}</button>
    </form>
  </DialogSheet>
</template>
