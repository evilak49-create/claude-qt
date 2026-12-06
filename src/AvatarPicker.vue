<script setup>
import { computed, onUnmounted, ref } from 'vue'
import DialogSheet from './DialogSheet.vue'
import RegionAvatar from './RegionAvatar.vue'
import { demo } from './demo-platform.js'
import { countryAvatarGallery, countryAvatarImage } from './country-avatars.js'

const props = defineProps({ country: String, photo: String, preset: Number, presetCountry: String, saving: Boolean, error: String })
const emit = defineEmits(['close', 'save'])
const { l } = demo
const input = ref(null)
const gallery = computed(() => countryAvatarGallery(props.country))
const countryNames = computed(() => new Intl.DisplayNames([demo.locale.value], { type: 'region' }))
const currentCountry = props.presetCountry || props.country
const choice = ref(countryAvatarImage(currentCountry) && [1, 2].includes(props.preset)
  ? { country: currentCountry, preset: props.preset } : null)
const file = ref(null)
const preview = ref('')
const reading = ref(false)
const fileError = ref('')
const types = ['image/jpeg', 'image/png', 'image/webp']
let active = true

function clearPhoto() {
  if (preview.value) URL.revokeObjectURL(preview.value)
  preview.value = ''
  file.value = null
}

function select(portrait) {
  clearPhoto()
  fileError.value = ''
  choice.value = portrait
}

async function prepare(event) {
  const [source] = event.target.files
  event.target.value = ''
  if (!source) return
  fileError.value = ''
  if ((source.type && !types.includes(source.type)) || source.size > 10 * 1024 * 1024) {
    fileError.value = l('请选择不超过 10 MB 的 JPG、PNG 或 WebP 图片。', 'Choose a JPG, PNG or WebP image of at most 10 MB.')
    return
  }
  reading.value = true
  const url = URL.createObjectURL(source)
  try {
    const image = new Image()
    image.src = url
    await image.decode()
    const crop = Math.min(image.naturalWidth, image.naturalHeight)
    const canvas = document.createElement('canvas')
    canvas.width = canvas.height = Math.min(crop, 512)
    canvas.getContext('2d').drawImage(image, (image.naturalWidth - crop) / 2, (image.naturalHeight - crop) / 2,
      crop, crop, 0, 0, canvas.width, canvas.height)
    const blob = await new Promise(resolve => canvas.toBlob(resolve, 'image/webp', 0.9))
    if (!blob) throw new Error('Image encoding failed')
    if (active) {
      select(null)
      file.value = blob
      preview.value = URL.createObjectURL(blob)
    }
  } catch {
    if (active) fileError.value = l('无法读取这张图片，请重新选择。', 'Could not read this image. Choose another one.')
  } finally {
    URL.revokeObjectURL(url)
    reading.value = false
  }
}

onUnmounted(() => { active = false; clearPhoto() })
</script>

<template>
  <DialogSheet class="region-avatar-sheet" :title="l('更换头像', 'Change avatar')" :dismissible="!saving" @close="emit('close')">
    <div class="region-avatar-options">
      <button type="button" class="button button-secondary" :disabled="reading || saving" @click="emit('save', { preset: null, file: null })">{{ l('恢复默认头像', 'Restore default avatar') }}</button>
      <input ref="input" type="file" :accept="types.join(',')" hidden @change="prepare" />
      <button type="button" class="button button-secondary" :disabled="reading || saving" @click="input.click()">{{ reading ? l('正在读取…', 'Reading…') : l('上传图片', 'Upload image') }}</button>
    </div>
    <div v-if="preview || photo && choice === null" class="region-avatar-upload-preview"><RegionAvatar :photo="preview || photo" /></div>
    <div class="region-avatar-grid">
      <button v-for="portrait in gallery" :key="portrait.country + portrait.preset" type="button"
        :aria-label="`${countryNames.of(portrait.country)} · ${l('头像 {number}', 'Avatar {number}', { number: portrait.preset })}`"
        :aria-pressed="choice?.country === portrait.country && choice?.preset === portrait.preset" :disabled="reading || saving" @click="select(portrait)">
        <RegionAvatar :country="portrait.country" :preset="portrait.preset" />
      </button>
    </div>
    <p v-if="fileError || error" class="sheet-message danger" role="alert">{{ fileError || error }}</p>
    <button type="button" class="button button-primary full" :disabled="reading || saving || (!file && !choice)"
      @click="emit('save', { preset: choice?.preset ?? null, presetCountry: choice?.country ?? null, file })">{{ saving ? l('保存中…', 'Saving…') : l('保存头像', 'Save avatar') }}</button>
  </DialogSheet>
</template>

<style scoped>
.region-avatar-sheet { max-height: calc(100dvh - 12px); }
.region-avatar-options { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 8px; }
.region-avatar-options .button { font-size: 13px; }
.region-avatar-grid { display: grid; grid-template-columns: repeat(5, minmax(0, 1fr)); gap: 6px; max-block-size: min(48dvh, 390px); margin-block: 12px; padding: 2px; overflow-y: auto; overscroll-behavior: contain; }
.region-avatar-grid button, .region-avatar-upload-preview { width: 100%; aspect-ratio: 1; padding: 3px; border: 1px solid var(--line); border-radius: 16px; background: var(--secondary-surface); }
.region-avatar-grid button[aria-pressed='true'] { border-color: var(--accent-text); box-shadow: inset 0 0 0 1px var(--accent-text); }
.region-avatar-grid button:focus-visible { outline-offset: -2px; }
.region-avatar-grid .region-avatar, .region-avatar-upload-preview .region-avatar { border-radius: 12px; }
.region-avatar-upload-preview { width: 64px; margin: 10px auto 0; }
</style>
