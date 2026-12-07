<template>
  <div class="page page--plain">
    <BackBar title="通知公告" />

    <p v-if="portalNoticeListOffline" class="cache-tip">
      {{ offlineLabel
      }}<template v-if="portalNoticeListCachedAt"
        >（更新于 {{ formatDateTime(portalNoticeListCachedAt)
        }}{{ portalNoticeListExpired ? '，已过期' : '' }}）</template
      >
    </p>

    <p v-if="error && items.length" class="tiny error-tip">刷新失败：{{ error }}（显示上次数据）</p>
    <p v-if="portalNoticeList?.truncated" class="tiny truncate-tip">
      仅显示前 {{ items.length }} 条，共 {{ portalNoticeList.total }} 条
    </p>

    <LoadState
      v-if="!items.length"
      :loading="loading"
      :error="error"
      loading-text="正在加载教务通知…"
      @retry="reload"
    />

    <section v-if="items.length" class="card list stagger">
      <button v-for="item in items" :key="item.id" class="notice-row" @click="open(item.id)">
        <div class="notice-main">
          <p class="notice-title">{{ item.title }}</p>
          <p class="tiny notice-meta">
            <span v-if="item.pinned" class="pin">置顶</span>
            {{ formatListDate(item.date)
            }}<template v-if="item.publisher"> · {{ item.publisher }}</template>
          </p>
        </div>
        <AppIcon name="chevron-right" />
      </button>
    </section>

    <section v-else-if="!error && !loading" class="card">
      <EmptyState title="暂无通知" description="教务系统暂无通知公告。" />
    </section>

    <p v-if="!error && portalNoticeListCachedAt" class="tiny footnote">
      更新于 {{ formatDateTime(portalNoticeListCachedAt) }}
    </p>
  </div>
</template>

<script setup>
import { computed, onMounted } from 'vue'
import { storeToRefs } from 'pinia'
import { useRouter } from 'vue-router'
import { useAcademicStore } from '../stores/academic'
import { useCacheOfflineLabel } from '../composables/useCacheOfflineLabel'
import { formatDateTime, formatListDate } from '../utils/date'
import BackBar from '../components/BackBar.vue'
import AppIcon from '../components/AppIcon.vue'
import EmptyState from '../components/EmptyState.vue'
import LoadState from '../components/LoadState.vue'

const router = useRouter()
const academic = useAcademicStore()
const offlineLabel = useCacheOfflineLabel()
const {
  portalNoticeList,
  portalNoticeListLoading,
  portalNoticeListOffline,
  portalNoticeListCachedAt,
  portalNoticeListExpired,
  errors
} = storeToRefs(academic)
const loading = portalNoticeListLoading

const items = computed(() => portalNoticeList.value?.items || [])
const error = computed(() => errors.value.portalNoticeList)

function open(id) {
  router.push(`/notices/${id}`)
}

function reload() {
  academic.loadPortalNoticeList({ force: true })
}

onMounted(() => {
  academic.loadPortalNoticeList()
})
</script>

<style scoped>
.list {
  padding: 4px 16px;
}

.notice-row {
  width: 100%;
  min-height: 56px;
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 14px 0;
  border-bottom: 1px solid var(--border);
  border-radius: var(--radius-sm);
  text-align: left;
  color: var(--text-tertiary);
  transition: background-color var(--dur-fast) var(--ease-standard);
}

.notice-row:active {
  background: var(--card-muted);
}

.notice-row:last-of-type {
  border-bottom: none;
}

.notice-main {
  flex: 1;
  min-width: 0;
}

.notice-title {
  font-size: var(--font-body-size);
  line-height: 1.5;
  color: var(--text);
  margin-bottom: 4px;
}

.notice-meta {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 0 6px;
}

/* 置顶标记移到元信息行：标题起点因此全部对齐，
   标记本身改成中性描边小签，不再用红色抢走「重要通知」的注意力 */
.pin {
  display: inline-flex;
  align-items: center;
  height: 16px;
  padding: 0 5px;
  border-radius: 4px;
  border: 1px solid var(--border);
  font-size: 10px;
  line-height: 1;
  color: var(--text-secondary);
  flex: none;
}

.error-tip {
  margin-bottom: 10px;
  color: var(--danger);
}

.truncate-tip {
  margin-bottom: 8px;
  color: var(--text-tertiary);
}
</style>
