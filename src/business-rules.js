const calendar = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'Asia/Singapore', year: 'numeric', month: '2-digit', day: '2-digit',
})

export const singaporeDate = (date = new Date()) => calendar.format(date)

export function moneyCents(input) {
  const value = String(input ?? '').trim()
  if (!/^\d{1,10}(?:\.\d{1,2})?$/.test(value)) return null
  const [whole, fraction = ''] = value.split('.')
  return Number(whole) * 100 + Number(fraction.padEnd(2, '0'))
}

export function investmentQuote(project, shares) {
  const daily = project.daily * shares
  return { cost: project.price * shares, daily, total: daily * project.days }
}

export function withdrawalQuote(amount, fee) {
  return { amount, fee, debit: amount + fee }
}

export function eggReward(target, current, firstPercent) {
  if (!current) return Math.round(target * firstPercent / 100)
  const remaining = target - current
  return remaining <= 1 ? remaining : Math.round(remaining * 30 / 100)
}
