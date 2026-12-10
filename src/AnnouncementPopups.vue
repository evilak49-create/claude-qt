<script>
const seenThisVisit = new Set()
</script>

<script setup>
import { computed, ref, watch } from 'vue'
import DialogSheet from './DialogSheet.vue'
import illustration from './assets/announcement-megaphone.png'
import { demo } from './demo-platform.js'
import { matchesDisplayLanguage } from './language-fallback.js'
import { api, server, signedIn } from './member-api.js'

const { l, locale } = demo
const storageKey = 'rental-dismissed-announcements'
const queue = ref([])
const pending = ref(false)
const translationPending = ref(false)
const error = ref('')
const active = computed(() => queue.value[0])
const viewport = ref(null)
const content = ref(null)
const scrollThumb = ref(null)
let loadVersion = 0

function getAnnouncements(member, language) {
  return api(member ? 'member/announcements' : 'announcements', { query: { language } })
}

function updateScrollThumb() {
  if (!viewport.value) return
  const { clientHeight, scrollHeight, scrollTop } = viewport.value
  const travel = scrollHeight - clientHeight
  if (travel <= 1 || !clientHeight) {
    scrollThumb.value = null
    return
  }
  const height = Math.min(clientHeight, Math.max(24, clientHeight ** 2 / scrollHeight))
  const progress = Math.min(1, Math.max(0, scrollTop / travel))
  scrollThumb.value = { height: height + 'px', top: progress * (clientHeight - height) + 'px' }
}

watch([viewport, content], ([view, body], _, onCleanup) => {
  scrollThumb.value = null
  if (!view || !body) return
  const observer = new ResizeObserver(updateScrollThumb)
  observer.observe(view)
  observer.observe(body)
  updateScrollThumb()
  onCleanup(() => observer.disconnect())
}, { flush: 'post' })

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
  translationPending.value = false
  error.value = ''
  pending.value = false
  try {
    const announcements = await getAnnouncements(member, locale.value)
    if (version !== loadVersion) return
    updateQueue(announcements, member, locale.value)
  } catch { /* The announcement list is retried on the next visit. */ }
}

function updateQueue(announcements, member, language) {
  const dismissed = new Set(member ? [] : guestDismissed())
  const unseen = announcements.filter(({ id }) => !dismissed.has(id) && !seenThisVisit.has(id))
  translationPending.value = unseen.some((announcement) => announcement.translation_pending)
  queue.value = unseen.filter(({ body }) => matchesDisplayLanguage(body, language)).map((announcement) =>
    matchesDisplayLanguage(announcement.title, language) ? announcement : { ...announcement, title: l('公告', 'Announcement') })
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

watch([translationPending, signedIn, locale], ([waiting, member, language], _, onCleanup) => {
  if (!waiting) return

  const version = loadVersion
  let remaining = 12
  let cancelled = false
  let timer = setTimeout(refresh, 5000)
  onCleanup(() => {
    cancelled = true
    clearTimeout(timer)
  })

  function stillOpen() {
    return !cancelled && loadVersion === version && translationPending.value
  }

  async function refresh() {
    if (!stillOpen()) return
    if (!pending.value) {
      try {
        const announcements = await getAnnouncements(member, language)
        if (stillOpen() && !pending.value) updateQueue(announcements, member, language)
      } catch { /* Keep showing the current announcement while the next check is pending. */ }
    }
    if (stillOpen() && --remaining > 0) timer = setTimeout(refresh, 5000)
  }
})
</script>

<template>
  <DialogSheet v-if="active" :key="active.id" class="announcement-popup" :title="active.title"
    :dismissible="!pending" @close="close">
    <template #heading>
      <img class="announcement-illustration" :src="illustration" width="108" height="86" alt="">
      <span class="announcement-title visually-hidden" tabindex="-1" autofocus>{{ active.title }}</span>
    </template>
    <template #default="{ close: closeDialog }">
      <div class="announcement-scroll">
        <div ref="viewport" class="announcement-viewport" :tabindex="scrollThumb ? 0 : undefined"
          role="region" :aria-label="l('公告正文', 'Announcement content')" @scroll.passive="updateScrollThumb">
          <div ref="content">
            <div v-if="active.body_html" class="announcement-body article-rich-body" v-html="active.body_html"></div>
            <p v-else class="announcement-body">{{ active.body }}</p>
          </div>
        </div>
        <span v-if="scrollThumb" class="announcement-scroll-track" aria-hidden="true">
          <span class="announcement-scroll-thumb" :style="scrollThumb"></span>
        </span>
      </div>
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
  height: min(500px, calc(100dvh - var(--safe-top) - var(--safe-bottom) - 24px));
  max-height: none;
  overflow: hidden;
  margin: auto;
  border-color: var(--neon-card-line);
  border-radius: 24px;
  background: radial-gradient(90% 55% at 50% 0%, color-mix(in srgb, var(--accent) 14%, transparent), transparent 70%),
    linear-gradient(175deg, var(--neon-project-panel), var(--surface));
  box-shadow: 0 24px 60px -12px rgb(0 0 0 / 64%);
}
.announcement-popup::backdrop { backdrop-filter: blur(6px); }
.announcement-popup :deep(.sheet-body) { display: flex; flex-direction: column; height: 100%; padding: 16px clamp(14px, 5vw, 20px) 12px; }
.announcement-popup :deep(.sheet-header) {
  position: relative;
  flex: none;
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
.announcement-title:focus { outline: none; }
.announcement-popup :deep(.sheet-close .app-icon) {
  width: 14px;
  height: 14px;
  filter: var(--control-icon-filter);
  opacity: .58;
}
.announcement-popup :deep(.sheet-close:focus-visible) { outline: none; background: var(--secondary-surface); }
.announcement-popup :deep(.sheet-close:focus-visible .app-icon) { opacity: 1; }
.announcement-illustration { display: block; margin: 0 auto 2px; object-fit: contain; }
.announcement-scroll { position: relative; flex: 1; min-height: 0; }
.announcement-viewport {
  height: 100%;
  padding-right: 12px;
  overflow: hidden auto;
  overscroll-behavior: contain;
  scrollbar-width: none;
}
.announcement-viewport::-webkit-scrollbar { display: none; }
.announcement-scroll-track {
  position: absolute;
  top: 0;
  right: 0;
  bottom: 0;
  width: 4px;
  border-radius: 99px;
  background: var(--line);
  pointer-events: none;
}
.announcement-scroll-thumb { position: absolute; right: 0; width: 100%; border-radius: inherit; background: var(--muted); }
.announcement-body { margin: 0; color: var(--muted); font-size: 13px; line-height: 1.6; overflow-wrap: anywhere; }
p.announcement-body { white-space: pre-wrap; }
.announcement-body :deep(p + p), .announcement-body :deep(h2), .announcement-body :deep(h3) { margin-block: .65rem; }
.announcement-body :deep(h2), .announcement-body :deep(h3) { color: var(--neon-ink); font-weight: 700; }
.announcement-body :deep(ol) { display: grid; gap: 10px; margin: 0; padding-inline-start: 22px; list-style: decimal; }
.announcement-body :deep(ol li) { margin: 0; padding-inline-start: 4px; }
.announcement-body :deep(ol li::marker) { color: var(--accent-text); font-weight: 800; }
.announcement-body :deep(ol li > strong) { display: block; margin-block-end: 2px; color: var(--neon-ink); font-size: 14px; }
.announcement-actions { display: grid; flex: none; gap: 4px; margin-block-start: 14px; }
.announcement-actions .button { min-height: 48px; overflow-wrap: anywhere; }
.announcement-hide { min-height: 44px; background: transparent; color: var(--muted); font-size: 13px; }
@media (max-height: 420px) {
  .announcement-illustration { height: 46px; }
}
@media (prefers-reduced-motion: no-preference) {
  .announcement-popup[open] { animation: announcement-open 220ms ease-out both; }
}
@keyframes announcement-open {
  from { opacity: 0; transform: translateY(10px) scale(.96); }
  to { opacity: 1; transform: translateY(0) scale(1); }
}
</style>
