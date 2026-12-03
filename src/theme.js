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
  document.documentElement.dataset.appearance = appearance.value
  if (themeColor) themeColor.content = appearance.value === 'light' ? '#f9fbff' : '#090d15'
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
