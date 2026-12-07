<script>
const seenThisVisit = new Set()
</script>

<script setup>
import { computed, ref, watch } from 'vue'
import DialogSheet from './DialogSheet.vue'
import illustration from './assets/announcement-megaphone.png'
import { demo } from './demo-platform.js'
import { api, server, signedIn } from './member-api.js'

const { go, l, locale } = demo
const storageKey = 'rental-dismissed-announcements'
const queue = ref([])
const pending = ref(false)
const error = ref('')
const active = computed(() => queue.value[0])
let loadVersion = 0

function guestDismissed() {
  try {
    const values = JSON.parse(localStorage.getItem(storageKey) ?? '[]')
    return Array.isArray(values) ? values : []
  } catch {
    return []
  }
}

async function load(member) {
  const version = ++loadVersion
  queue.value = []
  error.value = ''
  pending.value = false
  try {
    const announcements = await api(member ? 'member/announcements' : 'announcements', { query: { language: locale.value } })
    if (version !== loadVersion) return
    const dismissed = new Set(member ? [] : guestDismissed())
    queue.value = announcements.filter(({ id }) => !dismissed.has(id) && !seenThisVisit.has(id))
  } catch { /* The announcement list is retried on the next visit. */ }
}

function close() {
  if (!active.value || pending.value) return
  seenThisVisit.add(active.value.id)
  queue.value = queue.value.slice(1)
  error.value = ''
}

async function dismiss() {
  if (!active.value || pending.value) return
  const id = active.value.id
  const version = loadVersion
  pending.value = true
  error.value = ''
  try {
    if (signedIn.value) await api('announcements/' + id + '/dismiss', { method: 'POST' })
    else localStorage.setItem(storageKey, JSON.stringify([...new Set([...guestDismissed(), id])]))
    if (version === loadVersion && active.value?.id === id) {
      pending.value = false
      close()
    }
  } catch {
    if (version === loadVersion) error.value = server.languagePack['announcements.saveFailure'] ||
      l('保存失败，请重试。', 'Could not save your preference. Try again.')
  } finally {
    if (version === loadVersion) pending.value = false
  }
}

watch([signedIn, locale], ([member]) => load(member), { immediate: true })
</script>

<template>
  <DialogSheet v-if="active" :key="active.id" class="announcement-popup" :title="active.title"
    :dismissible="!pending" @close="close">
    <template #heading>
      <img class="announcement-illustration" :src="illustration" width="108" height="86" alt="">
      <span>{{ active.title }}</span>
    </template>
    <template #default="{ close: closeDialog }">
      <div v-if="active.body_html" class="announcement-body article-rich-body" v-html="active.body_html"></div>
      <p v-else class="announcement-body">{{ active.body }}</p>
      <p class="announcement-support">
        <span>{{ l('需要协助？', 'Need help?') }}</span>
        <a href="#/support" @click.exact.prevent="close(); go('support')">
          {{ l('联系客服', 'Contact support') }} <span aria-hidden="true">›</span>
        </a>
      </p>
      <p v-if="error" class="inline-message danger" role="alert">{{ error }}</p>
      <div class="announcement-actions">
        <button class="button button-primary" type="button" :disabled="pending" @click="closeDialog">
          {{ l('我知道了', 'Got it') }}
        </button>
        <button class="announcement-hide" type="button" :disabled="pending" @click="dismiss">
          {{ server.languagePack['announcements.hide'] || l('不再显示', 'Don’t show again') }}
        </button>
      </div>
    </template>
  </DialogSheet>
</template>

<style scoped>
.announcement-popup {
  inset: 0;
  width: min(calc(100% - 32px), 340px);
  max-height: calc(100dvh - var(--safe-top) - var(--safe-bottom) - 24px);
  margin: auto;
  border-color: var(--neon-card-line);
  border-radius: 24px;
  background: radial-gradient(90% 55% at 50% 0%, color-mix(in srgb, var(--accent) 14%, transparent), transparent 70%),
    linear-gradient(175deg, var(--neon-project-panel), var(--surface));
  box-shadow: 0 24px 60px -12px rgb(0 0 0 / 64%);
}
.announcement-popup::backdrop { backdrop-filter: blur(6px); }
.announcement-popup :deep(.sheet-body) { padding: 16px clamp(14px, 5vw, 20px) 12px; }
.announcement-popup :deep(.sheet-header) {
  position: relative;
  display: block;
  margin-block-end: 12px;
  padding: 2px 12px 0;
  background: transparent;
  text-align: center;
}
.announcement-popup :deep(.sheet-header h2) { font-size: 18px; line-height: 1.4; overflow-wrap: anywhere; }
.announcement-popup :deep(.sheet-close) {
  position: absolute;
  inset-block-start: -8px;
  inset-inline-end: -8px;
  min-inline-size: 44px;
  min-block-size: 44px;
  border-radius: 50%;
  background: transparent;
}
.announcement-popup :deep(.sheet-close .app-icon) { width: 16px; height: 16px; filter: var(--control-icon-filter); }
.announcement-illustration { display: block; margin: 0 auto 2px; object-fit: contain; }
.announcement-body { margin: 0; color: var(--muted); font-size: 13px; line-height: 1.6; overflow-wrap: anywhere; }
p.announcement-body { white-space: pre-wrap; }
.announcement-body :deep(p + p), .announcement-body :deep(h2), .announcement-body :deep(h3) { margin-block: .65rem; }
.announcement-body :deep(h2), .announcement-body :deep(h3) { color: var(--neon-ink); font-weight: 700; }
.announcement-body :deep(ol) { display: grid; gap: 10px; margin: 0; padding-inline-start: 22px; list-style: decimal; }
.announcement-body :deep(ol li) { margin: 0; padding-inline-start: 4px; }
.announcement-body :deep(ol li::marker) { color: var(--accent-text); font-weight: 800; }
.announcement-body :deep(ol li > strong) { display: block; margin-block-end: 2px; color: var(--neon-ink); font-size: 14px; }
.announcement-support {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  justify-content: space-between;
  gap: 2px 10px;
  margin-block-start: 14px;
  padding: 0 10px;
  border: 1px solid var(--line);
  border-radius: 12px;
  background: color-mix(in srgb, var(--subtle) 64%, transparent);
  color: var(--muted);
  font-size: 13px;
}
.announcement-support a { display: inline-flex; align-items: center; gap: 4px; min-height: 44px; color: var(--accent-text); font-weight: 650; text-decoration: none; }
.announcement-actions { display: grid; gap: 4px; margin-block-start: 14px; }
.announcement-actions .button { min-height: 48px; overflow-wrap: anywhere; }
.announcement-hide { min-height: 44px; background: transparent; color: var(--muted); font-size: 13px; }
@media (prefers-reduced-motion: no-preference) {
  .announcement-popup[open] { animation: announcement-open 220ms ease-out both; }
}
@keyframes announcement-open {
  from { opacity: 0; transform: translateY(10px) scale(.96); }
  to { opacity: 1; transform: translateY(0) scale(1); }
}
</style>
