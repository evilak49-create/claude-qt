<script setup>
import EmptyState from './EmptyState.vue'
import LoadState from './LoadState.vue'
import PageTitle from './PageTitle.vue'
import { demo } from './demo-platform.js'
import { api, live, useRemote } from './member-api.js'

const props = defineProps({
  slug: { type: String, required: true },
  fallback: { type: String, default: undefined },
})
const { l, locale, t } = demo
const article = useRemote(
  () => live ? props.slug + '|' + locale.value : null,
  () => api('help/articles/' + encodeURIComponent(props.slug), { query: { language: locale.value }, anonymous: true }),
  { pageCopy: true },
)
</script>

<template>
  <PageTitle :title="article.data.value?.title?.text || t('help')" :fallback="fallback" />
  <LoadState v-if="article.busy.value || article.error.value" :busy="article.busy.value" :error="article.error.value" @retry="article.reload" />
  <article v-else-if="article.data.value?.body?.text" class="detail-document">
    <div class="article-rich-body" v-html="article.data.value.body_html"></div>
  </article>
  <EmptyState v-else-if="article.data.value" :message="l('本文暂未翻译。', 'This article has not been translated yet.')" />
  <EmptyState v-else :message="l('暂无帮助文章', 'No help articles yet')" />
</template>
