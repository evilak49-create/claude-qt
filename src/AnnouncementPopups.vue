<script>
const seenThisVisit = new Set()
</script>

<script setup>
import { computed, ref, watch } from 'vue'
import DialogSheet from './DialogSheet.vue'
import { demo } from './demo-platform.js'
import { api, server, signedIn } from './member-api.js'

const { l, locale } = demo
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
    <template #default="{ close: closeDialog }">
      <div v-if="active.body_html" class="announcement-body article-rich-body" v-html="active.body_html"></div>
      <p v-else class="announcement-body">{{ active.body }}</p>
      <p v-if="error" class="inline-message danger" role="alert">{{ error }}</p>
      <div class="announcement-actions">
        <button class="button button-secondary" type="button" :disabled="pending" @click="dismiss">
          {{ server.languagePack['announcements.hide'] || l('不再显示', 'Don’t show again') }}
        </button>
        <button class="button button-primary" type="button" :disabled="pending" @click="closeDialog">{{ demo.t('close') }}</button>
      </div>
    </template>
  </DialogSheet>
</template>

<style scoped>
.announcement-popup { inset: 0; width: min(calc(100% - 32px), 420px); margin: auto; border-radius: 16px; }
.announcement-body { margin-block: 0 1rem; overflow-wrap: anywhere; }
p.announcement-body { white-space: pre-wrap; }
.announcement-actions { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 8px; }
.announcement-actions .button { min-height: 44px; overflow-wrap: anywhere; }
.announcement-body :deep(p + p), .announcement-body :deep(h2), .announcement-body :deep(h3),
.announcement-body :deep(ol), .announcement-body :deep(ul) { margin-block: .65rem; }
.announcement-body :deep(h2), .announcement-body :deep(h3) { font-weight: 700; }
.announcement-body :deep(ol), .announcement-body :deep(ul) { padding-inline-start: 1.4em; }
.announcement-body :deep(ol) { list-style-type: decimal; }
.announcement-body :deep(ul) { list-style-type: disc; }
</style>
