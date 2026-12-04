<template>
  <div class="page page--plain">
    <BackBar title="课表变更" />

    <div class="chips">
      <button
        v-for="chip in chips"
        :key="chip.key"
        class="chip"
        :class="{ 'is-active': filter === chip.key }"
        @click="filter = chip.key"
      >
        {{ chip.label }}
      </button>
    </div>

    <div v-if="!changes.loaded" class="card loading">
      <SkeletonList :rows="3" label="正在加载变更记录…" />
    </div>
    <div v-else-if="changes.error && !changes.entries.length" class="card error-card">
      <p class="error-text">{{ changes.error }}</p>
      <button class="error-retry" @click="retry">重试</button>
    </div>
    <div v-else-if="!groups.length" class="card">
      <EmptyState icon="calendar" :title="emptyTitle" :description="emptyDescription" />
    </div>
    <template v-else>
      <section v-for="group in groups" :key="group.label" class="group">
        <h2 class="section-title">{{ group.label }}</h2>
        <div class="card list stagger">
          <article v-for="entry in group.items" :key="entry.id" class="entry">
            <div class="entry-head">
              <span class="tag" :class="`tag--${metaOf(entry).tone}`">{{
                metaOf(entry).label
              }}</span>
              <span class="entry-course">{{ entry.courseName }}</span>
            </div>
            <p class="entry-detail">{{ summaryOf(entry) }}</p>
            <p class="tiny">{{ detectedText(entry.detectedAt) }}</p>
          </article>
        </div>
      </section>
    </template>
  </div>
</template>

<script setup>
import { computed, onMounted, ref } from 'vue'
import { useChangesStore } from '../stores/changes'
import { changeMeta, changeSummary, dateGroupLabel, detectedText } from '../utils/changeLabels'
import BackBar from '../components/BackBar.vue'
import EmptyState from '../components/EmptyState.vue'
import SkeletonList from '../components/SkeletonList.vue'

const changes = useChangesStore()
const filter = ref('all')

const chips = [
  { key: 'all', label: '全部' },
  { key: 'cancel', label: '停课' },
  { key: 'move', label: '调课' },
  { key: 'add', label: '新增' },
  { key: 'room', label: '换教室' }
]

const filtered = computed(() =>
  changes.entries.filter((entry) => filter.value === 'all' || entry.type === filter.value)
)

const groups = computed(() => {
  const grouped = new Map()
  for (const entry of filtered.value) {
    const label = dateGroupLabel(entry.detectedAt)
    if (!grouped.has(label)) grouped.set(label, [])
    grouped.get(label).push(entry)
  }
  return [...grouped.entries()].map(([label, items]) => ({ label, items }))
})

const activeChipLabel = computed(
  () => chips.find((chip) => chip.key === filter.value)?.label || '变更'
)

const emptyTitle = computed(() =>
  filter.value === 'all' ? '最近 30 天没有课表变更' : `没有${activeChipLabel.value}记录`
)

const emptyDescription = computed(() =>
  filter.value === 'all' ? '停课、调课、新增或换教室时会自动记在这里。' : '换一个筛选条件看看。'
)

function metaOf(entry) {
  return changeMeta(entry.type)
}

function summaryOf(entry) {
  return changeSummary(entry)
}

async function retry() {
  await changes.init()
  if (!changes.error) await changes.markAllRead()
}

onMounted(async () => {
  await changes.init()
  // 进入列表即视为看过，清掉提醒条与红点
  await changes.markAllRead()
})
</script>

<style scoped>
.chips {
  display: flex;
  gap: 8px;
  margin-bottom: 14px;
  overflow-x: auto;
  -webkit-overflow-scrolling: touch;
}

.chip {
  flex: none;
  min-height: 36px;
  padding: 6px 14px;
  border-radius: var(--radius-full);
  background: var(--card-muted);
  color: var(--text-secondary);
  font-size: var(--font-caption-size);
  transition:
    background-color var(--dur-fast) var(--ease-standard),
    color var(--dur-fast) var(--ease-standard);
}

.chip.is-active {
  background: var(--brand-soft);
  color: var(--brand);
  font-weight: var(--weight-semibold);
}

.loading {
  padding: 16px;
  text-align: left;
  color: var(--text-secondary);
}

.error-card {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 10px;
  padding: 32px 16px;
}

.error-text {
  font-size: var(--font-body-sm-size);
  color: var(--danger);
}

.error-retry {
  min-height: 40px;
  padding: 7px 18px;
  border-radius: var(--radius-full);
  background: var(--brand-soft);
  color: var(--brand);
  font-size: var(--font-caption-size);
  font-weight: var(--weight-semibold);
}

.group {
  margin-bottom: 4px;
}

.section-title {
  font-size: var(--font-body-sm-size);
  font-weight: var(--weight-semibold);
  color: var(--text-secondary);
  margin: 16px 0 8px 4px;
}

.list {
  padding: 2px 16px;
}

.entry {
  padding: 13px 0;
  border-bottom: 1px solid var(--border);
}

.entry:last-child {
  border-bottom: none;
}

.entry-head {
  display: flex;
  align-items: center;
  gap: 8px;
}

.entry-course {
  font-size: var(--font-body-size);
  line-height: var(--font-body-line);
  font-weight: var(--weight-semibold);
}

.entry-detail {
  margin-top: 4px;
  font-size: var(--font-caption-size);
  line-height: 1.45;
  color: var(--text-secondary);
}

.tag {
  flex: none;
  padding: 2px 7px;
  border-radius: 6px;
  font-size: var(--font-micro-size);
  font-weight: var(--weight-semibold);
}

.tag--danger {
  background: var(--danger-soft);
  color: var(--danger);
}

.tag--warning {
  background: var(--warning-soft);
  color: var(--warning);
}

.tag--success {
  background: var(--success-soft);
  color: var(--success);
}

.tag--muted {
  background: var(--card-muted);
  color: var(--text-tertiary);
}
</style>
