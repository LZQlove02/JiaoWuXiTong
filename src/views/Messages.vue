<template>
  <div class="page page--plain">
    <BackBar title="消息" />

    <div class="mode-tabs">
      <span
        class="mode-thumb"
        :style="{ transform: mode === 'all' ? 'translateX(calc(100% + 2px))' : 'translateX(0)' }"
        aria-hidden="true"
      ></span>
      <button
        v-for="tab in modeTabs"
        :key="tab.key"
        type="button"
        class="mode-tab"
        :class="{ 'is-active': mode === tab.key }"
        @click="switchMode(tab.key)"
      >
        {{ tab.label }}
      </button>
    </div>

    <section class="card read-only">
      <span class="read-only-icon"><AppIcon name="info" /></span>
      <p class="read-only-text">仅查看，不标记已读</p>
    </section>

    <p v-if="currentOffline" class="cache-tip">
      {{ offlineLabel
      }}<template v-if="currentCachedAt"
        >（更新于 {{ formatDateTime(currentCachedAt)
        }}{{ currentExpired ? '，已过期' : '' }}）</template
      >
    </p>
    <p v-else-if="currentCachedAt" class="tiny update-tip">
      更新于 {{ formatDateTime(currentCachedAt) }}{{ currentExpired ? '，已过期' : '' }}
    </p>

    <LoadState
      :loading="currentLoading && !current"
      :error="currentError"
      loading-text="正在加载消息…"
      @retry="reload"
    />

    <template v-if="current">
      <div class="section-head">
        <h2>{{ mode === 'all' ? '全部消息' : '未阅消息' }}</h2>
        <span class="pill">共 {{ current.total }} 条</span>
      </div>

      <p v-if="current.truncated" class="tiny truncate-tip">
        仅显示前 {{ current.items.length }} 条，共 {{ current.total }} 条
      </p>

      <section v-if="current.items.length" class="card list stagger">
        <article v-for="msg in current.items" :key="msg.id" class="msg">
          <button
            class="msg-head"
            type="button"
            :aria-expanded="expandedId === msg.id"
            @click="toggle(msg.id)"
          >
            <div class="msg-main">
              <p class="msg-title">{{ msg.title }}</p>
              <p class="tiny msg-time">{{ formatShortTime(msg.time) }}</p>
            </div>
            <AppIcon name="chevron-right" class="chev" :class="{ open: expandedId === msg.id }" />
          </button>
          <div
            class="msg-expand"
            :class="{ 'is-open': expandedId === msg.id }"
            :aria-hidden="expandedId !== msg.id"
          >
            <div class="msg-expand-inner">
              <p class="msg-content">{{ msg.content || msg.title }}</p>
            </div>
          </div>
        </article>
      </section>

      <section v-else class="card">
        <EmptyState
          icon="message"
          :title="mode === 'all' ? '暂无消息' : '暂无未阅消息'"
          :description="mode === 'all' ? '教务系统当前没有消息。' : '教务系统当前没有未阅消息。'"
        />
      </section>
    </template>
  </div>
</template>

<script setup>
import { computed, onMounted, ref } from 'vue'
import { storeToRefs } from 'pinia'
import { useRoute } from 'vue-router'
import { useAcademicStore } from '../stores/academic'
import { useCacheOfflineLabel } from '../composables/useCacheOfflineLabel'
import { formatDateTime, formatShortTime } from '../utils/date'
import BackBar from '../components/BackBar.vue'
import AppIcon from '../components/AppIcon.vue'
import EmptyState from '../components/EmptyState.vue'
import LoadState from '../components/LoadState.vue'

const route = useRoute()
const academic = useAcademicStore()
const offlineLabel = useCacheOfflineLabel()
const {
  messages,
  messagesLoading,
  messagesOffline,
  messagesCachedAt,
  messagesExpired,
  messagesAll,
  messagesAllLoading,
  messagesAllOffline,
  messagesAllCachedAt,
  messagesAllExpired,
  errors
} = storeToRefs(academic)
const mode = ref('unread')
const modeTabs = [
  { key: 'unread', label: '未阅' },
  { key: 'all', label: '全部' }
]
const current = computed(() => (mode.value === 'all' ? messagesAll.value : messages.value))
const currentLoading = computed(() =>
  mode.value === 'all' ? messagesAllLoading.value : messagesLoading.value
)
const currentOffline = computed(() =>
  mode.value === 'all' ? messagesAllOffline.value : messagesOffline.value
)
const currentCachedAt = computed(() =>
  mode.value === 'all' ? messagesAllCachedAt.value : messagesCachedAt.value
)
const currentExpired = computed(() =>
  mode.value === 'all' ? messagesAllExpired.value : messagesExpired.value
)
const currentError = computed(() =>
  mode.value === 'all' ? errors.value.messagesAll : errors.value.messages
)
const expandedId = ref(route.query.id ? String(route.query.id) : '')

function toggle(id) {
  expandedId.value = expandedId.value === id ? '' : id
}

function switchMode(next) {
  if (mode.value === next) return
  mode.value = next
  academic.loadMessages(next)
}

function reload() {
  academic.loadMessages(mode.value, { force: true })
}

onMounted(reload)
</script>

<style scoped>
.update-tip {
  margin-bottom: 8px;
  text-align: center;
}

.mode-tabs {
  position: relative;
  display: flex;
  gap: 2px;
  padding: 3px;
  margin-bottom: 10px;
  border-radius: var(--radius);
  background: var(--card-muted);
}

.mode-thumb {
  position: absolute;
  top: 3px;
  bottom: 3px;
  left: 3px;
  width: calc(50% - 4px);
  border-radius: 9px;
  background: var(--card);
  box-shadow: var(--shadow);
  transition: transform var(--dur-base) var(--ease-standard);
}

.mode-tab {
  position: relative;
  z-index: 1;
  flex: 1;
  min-height: var(--control-h);
  padding: 9px 0;
  border-radius: 9px;
  background: transparent;
  color: var(--text-secondary);
  font-size: var(--font-body-sm-size);
}

.mode-tab.is-active {
  color: var(--brand);
  font-weight: var(--weight-semibold);
}

.read-only {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 9px 12px;
  margin-bottom: 10px;
  border: 0;
  border-radius: var(--radius-sm);
  background: var(--card-muted);
  box-shadow: none;
}

.read-only-icon {
  display: flex;
  color: var(--text-tertiary);
}

.read-only-text {
  font-size: var(--font-footnote-size);
  line-height: var(--font-footnote-line);
  color: var(--text-tertiary);
}

.section-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  margin: 12px 0 10px;
}

.section-head h2 {
  font-size: var(--font-caption-size);
  line-height: var(--font-caption-line);
  font-weight: 600;
  letter-spacing: 0.08em;
  color: var(--text-tertiary);
}

.list {
  padding: 4px 16px;
}

.msg {
  border-bottom: 1px solid var(--border);
}

.msg:last-child {
  border-bottom: none;
}

.msg-head {
  width: 100%;
  min-height: 56px;
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 13px 0;
  border-radius: var(--radius-sm);
  text-align: left;
  color: var(--text-tertiary);
  transition: background-color var(--dur-fast) var(--ease-standard);
}

.msg-head:active {
  background: var(--card-muted);
}

.msg-main {
  flex: 1;
  min-width: 0;
}

.msg-title {
  font-size: var(--font-body-size);
  line-height: 1.55;
  color: var(--text);
  display: -webkit-box;
  -webkit-line-clamp: 2;
  -webkit-box-orient: vertical;
  overflow: hidden;
}

.chev {
  flex: none;
  transition: transform var(--dur-base) var(--ease-standard);
}

.chev.open {
  transform: rotate(90deg);
}

.msg-expand {
  display: grid;
  grid-template-rows: 0fr;
  transition: grid-template-rows var(--dur-base) var(--ease-standard);
}

.msg-expand.is-open {
  grid-template-rows: 1fr;
}

.msg-expand-inner {
  min-height: 0;
  overflow: hidden;
}

.msg-time {
  margin-top: 2px;
  font-variant-numeric: tabular-nums;
}

.msg-content {
  padding: 0 0 14px;
  font-size: var(--font-caption-size);
  line-height: 1.75;
  color: var(--text-secondary);
  white-space: pre-wrap;
}

.footnote {
  margin-top: 14px;
  text-align: center;
}

.truncate-tip {
  margin-bottom: 8px;
  color: var(--text-tertiary);
}
</style>
