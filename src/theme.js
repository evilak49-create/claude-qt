import { ref, watch } from 'vue'

const storageKey = 'rental-appearance'
const systemDark = window.matchMedia('(prefers-color-scheme: dark)')
const themeColor = document.querySelector('meta[name="theme-color"]')

function readPreference() {
  try {
    const saved = localStorage.getItem(storageKey)
    if (saved === 'light' || saved === 'dark') return saved
  } catch {
    // System appearance still works when browser storage is unavailable.
  }
  return 'system'
}

export const appearance = ref(readPreference())

function applyAppearance() {
  const theme = appearance.value === 'system' ? (systemDark.matches ? 'dark' : 'light') : appearance.value
  document.documentElement.dataset.theme = theme
  if (themeColor) themeColor.content = theme === 'dark' ? '#12191b' : '#f9fcf8'
}

applyAppearance()
systemDark.addEventListener('change', applyAppearance)
watch(appearance, (value) => {
  applyAppearance()
  try {
    localStorage.setItem(storageKey, value)
  } catch {
    // Keep the current in-memory selection for this visit.
  }
}, { flush: 'sync' })
