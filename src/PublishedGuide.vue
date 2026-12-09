<script setup>
import LoadState from './LoadState.vue'
import { demo } from './demo-platform.js'
import { api, live, useRemote } from './member-api.js'

const props = defineProps({ slug: { type: String, required: true } })
const { locale } = demo
const article = useRemote(
  () => live ? props.slug + '|' + locale.value : null,
  () => api('help/articles/' + props.slug, { query: { language: locale.value } }),
  { pageCopy: true },
)
</script>

<template>
  <div v-if="live && article.data.value?.body_html" class="article-rich-body" v-html="article.data.value.body_html"></div>
  <LoadState v-else-if="live" :busy="article.busy.value" :error="article.error.value" @retry="article.reload" />
  <slot v-else />
</template>
