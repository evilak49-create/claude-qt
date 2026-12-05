<script>
const seenThisVisit = new Set()
</script>

<script setup>
import { computed, ref, watch } from 'vue'
import DialogSheet from './DialogSheet.vue'
import { demo } from './demo-platform.js'
import { api, server, signedIn } from './member-api.js'

const { l } = demo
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
    const announcements = await api(member ? 'member/announcements' : 'announcements')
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

watch(signedIn, load, { immediate: true })
</script>

<template>
  <DialogSheet v-if="active" :key="active.id" class="announcement-popup" :title="active.title"
    :dismissible="!pending" @close="close">
    <p class="announcement-body">{{ active.body }}</p>
    <p v-if="error" class="inline-message danger" role="alert">{{ error }}</p>
    <button class="button button-secondary full" type="button" :disabled="pending" @click="dismiss">
      {{ server.languagePack['announcements.hide'] || l('不再显示', 'Don’t show again') }}
    </button>
  </DialogSheet>
</template>

<style scoped>
.announcement-popup { inset: 0; width: min(calc(100% - 32px), 420px); margin: auto; border-radius: 16px; }
.announcement-body { margin-block: 0 1rem; white-space: pre-wrap; overflow-wrap: anywhere; }
</style>
