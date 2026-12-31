<template>
  <div class="page page--tab">
    <div class="title-row">
      <h1 class="page-title">成绩</h1>
      <button class="term-pill" type="button" :disabled="initializing" @click="openSheet">
        <span class="term-label">{{ selectedLabel }}</span>
        <svg
          viewBox="0 0 24 24"
          width="14"
          height="14"
          fill="none"
          stroke="currentColor"
          stroke-width="2"
          stroke-linecap="round"
          stroke-linejoin="round"
        >
          <path d="m6 9 6 6 6-6" />
        </svg>
      </button>
    </div>

    <p
      v-if="visibleGrades && (gradesOffline || (gradesLoading && gradesCachedAt))"
      class="cache-tip"
    >
      {{ gradesOffline ? offlineLabel : '正在刷新，显示缓存'
      }}<template v-if="gradesCachedAt"
        >（更新于 {{ formatDateTime(gradesCachedAt)
        }}{{ gradesExpired ? '，已过期' : '' }}）</template
      >
      <button
        v-if="gradesOffline && displayGroups.length"
        type="button"
        class="retry"
        @click="reload"
      >
        重试
      </button>
    </p>

    <section v-if="summary && summary.count" class="card summary">
      <div class="stat">
        <span class="stat-value">{{ gpaLabel }}</span>
        <span class="tiny">平均学分绩点</span>
      </div>
      <div class="stat">
        <span class="stat-value">{{ creditsLabel }}</span>
        <span class="tiny">总学分</span>
      </div>
      <div class="stat">
        <span class="stat-value">{{ summary.count }}</span>
        <span class="tiny">课程门数</span>
      </div>
    </section>

    <div v-if="(initializing || gradesLoading) && !displayGroups.length" class="card loading">
      <p v-if="gradesProgress.total" class="tiny loading-progress">
        正在加载成绩…（{{ gradesProgress.done }}/{{ gradesProgress.total }} 学期）
      </p>
      <SkeletonList :rows="5" label="正在加载成绩…" />
    </div>

    <section v-else-if="!displayGroups.length" class="card">
      <EmptyState
        icon="book"
        :title="emptyTitle"
        :description="emptyDescription"
        :action-label="canRetry ? '重试' : ''"
        @action="reload"
      />
    </section>

    <template v-else>
      <p v-if="errors.grades" class="error-text list-error">{{ errors.grades }}</p>
      <p v-if="partialLabel" class="cache-tip">
        {{ partialLabel }}
        <button type="button" class="retry" @click="reload">重试</button>
      </p>

      <div v-for="group in displayGroups" :key="group.key" class="term-group">
        <div class="section-head">
          <h2>{{ group.title }}</h2>
          <span class="pill">{{ group.grades.length }} 门</span>
        </div>

        <section class="card list stagger">
          <div v-for="item in group.grades" :key="item.id" class="grade-row">
            <div class="grade-main">
              <p class="grade-name">{{ item.courseName }}</p>
              <p class="grade-meta">{{ metaLine(item) }}</p>
            </div>
            <div class="grade-side">
              <span class="grade-score" :class="{ failed: isFailed(item) }">
                {{ item.score || '—' }}
              </span>
              <span v-if="item.gradePoint !== null" class="grade-point">
                绩点 {{ formatNumber(item.gradePoint) }}
              </span>
            </div>
          </div>
        </section>
      </div>

      <p v-if="fetchedLabel" class="footnote tiny">更新于 {{ fetchedLabel }}</p>
    </template>

    <transition name="sheet" @after-leave="onSheetAfterLeave">
      <div v-if="sheetOpen" class="sheet-mask" @click.self="closeSheet">
        <div class="sheet" role="dialog" aria-modal="true" aria-label="选择学期">
          <span class="sheet-grabber" aria-hidden="true"></span>
          <p class="sheet-title">选择学期</p>
          <div class="sheet-list">
            <button type="button" class="sheet-row" @click="selectAll">
              <span>全部学期</span>
              <span v-if="allMode" class="check">✓</span>
            </button>
            <button
              v-for="term in terms"
              :key="`${term.xnm}_${term.xqm}`"
              type="button"
              class="sheet-row"
              @click="selectTerm(term)"
            >
              <span>{{ term.label }}</span>
              <span v-if="isSelected(term)" class="check">✓</span>
            </button>
          </div>
          <p class="sheet-tip">第三学期为暑期短学期，通常没有课程安排。</p>
        </div>
      </div>
    </transition>
  </div>
</template>

<script setup>
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { storeToRefs } from 'pinia'
import { useAcademicStore } from '../stores/academic'
import { useCacheOfflineLabel } from '../composables/useCacheOfflineLabel'
import { useUiStore } from '../stores/ui'
import { formatDateTime } from '../utils/date'
import { isFailedGrade } from '../utils/gradeStatus'
import EmptyState from '../components/EmptyState.vue'
import SkeletonList from '../components/SkeletonList.vue'

const academic = useAcademicStore()
const offlineLabel = useCacheOfflineLabel()
const ui = useUiStore()
const {
  terms,
  currentTerm,
  grades,
  gradesProgress,
  gradesLoading,
  gradesOffline,
  gradesCachedAt,
  gradesExpired,
  errors
} = storeToRefs(academic)

const selectedTerm = ref(null)
const sheetOpen = ref(false)
const allMode = ref(false)
const initializing = ref(true)

// 重新进入页面时，初始化学期列表之前 store 可能仍保留上一页的学期或全部汇总。
const visibleGrades = computed(() => {
  const data = grades.value
  if (allMode.value) return data?.all ? data : null
  const term = selectedTerm.value || currentTerm.value
  return term && !data?.all && sameTerm(data?.term, term) ? data : null
})
const gradeList = computed(() => visibleGrades.value?.grades || [])
const displayGroups = computed(() => {
  if (allMode.value) {
    return (visibleGrades.value?.groups || []).map((group) => ({
      key: group.key,
      title: group.termLabel,
      grades: group.grades
    }))
  }
  return gradeList.value.length
    ? [{ key: 'current', title: '课程成绩', grades: gradeList.value }]
    : []
})
const selectedLabel = computed(() => {
  if (allMode.value) return '全部学期'
  return selectedTerm.value?.label || currentTerm.value?.label || '选择学期'
})
const partialLabel = computed(() => {
  const issues = []
  const partial = visibleGrades.value?.partial || []
  if (partial.length)
    issues.push(`部分学期加载失败：${partial.map((item) => item.termLabel).join('、')}`)
  if (visibleGrades.value?.truncated) issues.push('部分成绩未能加载')
  return issues.length ? `${issues.join('；')}。成绩不完整，暂不统计绩点和学分。` : ''
})
const summary = computed(() => (partialLabel.value ? null : visibleGrades.value?.summary))
const gpaLabel = computed(() => {
  const gpa = summary.value?.gpa
  return gpa === null || gpa === undefined ? '—' : Number(gpa).toFixed(2)
})
const creditsLabel = computed(() => formatNumber(summary.value?.totalCredits ?? 0))
const canRetry = computed(() =>
  Boolean(partialLabel.value || errors.value.grades || gradesOffline.value || !visibleGrades.value)
)
const emptyTitle = computed(() => (canRetry.value ? '成绩暂不可用' : '暂无成绩'))
const emptyDescription = computed(() => {
  if (partialLabel.value) return partialLabel.value
  if (errors.value.grades) return errors.value.grades
  if (canRetry.value) return '暂时无法确认最新成绩，请重试。'
  return allMode.value ? '该账号还没有任何学期成绩。' : '该学期还没有成绩记录。'
})
const fetchedLabel = computed(() => {
  const value = visibleGrades.value?.fetchedAt
  if (!value) return ''
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return ''
  return date.toLocaleTimeString('zh-CN', {
    hour12: false,
    hour: '2-digit',
    minute: '2-digit'
  })
})

function formatNumber(value) {
  const num = Number(value)
  if (!Number.isFinite(num)) return String(value ?? '')
  return String(Math.round(num * 100) / 100)
}

function metaLine(item) {
  const parts = []
  if (item.category && item.category !== '无') parts.push(item.category)
  if (item.credit !== null && item.credit > 0) {
    parts.push(`${formatNumber(item.credit)} 学分`)
  }
  if (item.teacher && item.teacher !== '无') parts.push(item.teacher)
  return parts.join(' · ')
}

function isFailed(item) {
  // 用与后台提醒同一套判定：数值 < 60，或「不合格 / 缺考」这类等级词
  return isFailedGrade(item.score)
}

function sameTerm(a, b) {
  return String(a?.xnm) === String(b?.xnm) && String(a?.xqm) === String(b?.xqm)
}

function isSelected(term) {
  return selectedTerm.value ? sameTerm(selectedTerm.value, term) : false
}

async function openSheet() {
  if (!terms.value.length) await academic.initTerms()
  if (terms.value.length) sheetOpen.value = true
}

function closeSheet() {
  sheetOpen.value = false
}

function selectAll() {
  closeSheet()
  if (allMode.value) return
  allMode.value = true
  selectedTerm.value = null
  academic.loadAllGrades(terms.value, { force: true })
}

function selectTerm(term) {
  closeSheet()
  allMode.value = false
  if (selectedTerm.value && sameTerm(selectedTerm.value, term)) return
  selectedTerm.value = term
  academic.loadGrades(term, { force: true })
}

async function loadSelected(force) {
  await academic.loadGrades(selectedTerm.value || currentTerm.value, { force })
  if (!disposed && !allMode.value && !selectedTerm.value && grades.value?.term) {
    selectedTerm.value = grades.value.term
  }
}

function reload() {
  if (allMode.value) return academic.loadAllGrades(terms.value, { force: true })
  return loadSelected(true)
}

let overlayRegistered = false

watch(sheetOpen, (open) => {
  if (open) {
    overlayRegistered = true
    ui.setOverlayCloser(closeSheet)
  }
})

// 关闭动画结束后才释放返回键拦截，避免面板仍可见时返回键直接离开页面
function onSheetAfterLeave() {
  if (sheetOpen.value || !overlayRegistered) return
  overlayRegistered = false
  ui.clearOverlayCloser(closeSheet)
}

let disposed = false
onMounted(async () => {
  await academic.initTerms()
  if (disposed) return
  initializing.value = false
  selectedTerm.value = currentTerm.value || null
  await loadSelected(false)
})

onBeforeUnmount(() => {
  disposed = true
  if (!initializing.value) academic.cancelGrades()
  if (overlayRegistered) {
    overlayRegistered = false
    ui.clearOverlayCloser(closeSheet)
  }
})
</script>

<style scoped>
.title-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
}

.term-pill {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  max-width: 62vw;
  min-height: var(--control-h);
  padding: 7px 12px;
  border-radius: var(--radius-full);
  border: 1px solid var(--border);
  background: var(--card);
  box-shadow: var(--shadow);
  font-size: var(--font-footnote-size);
  color: var(--text-secondary);
}

.term-pill:disabled {
  opacity: 0.6;
}

.term-pill svg {
  flex-shrink: 0;
  color: var(--brand);
}

.term-label {
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.retry {
  margin-left: 8px;
  padding: 4px 8px;
  color: var(--brand);
  font-weight: 600;
}

.summary {
  margin-top: 16px;
  display: flex;
  padding: 16px 4px;
}

.stat {
  flex: 1;
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 2px;
  padding: 2px 4px;
}

.stat + .stat {
  border-left: 1px solid var(--border);
}

.stat-value {
  font-size: 24px;
  line-height: 30px;
  font-weight: var(--weight-bold);
  color: var(--brand);
  letter-spacing: -0.01em;
  font-variant-numeric: tabular-nums;
}

.loading {
  margin-top: 12px;
  padding: 16px;
  color: var(--text-secondary);
  text-align: left;
}

.loading-progress {
  margin-bottom: 12px;
  text-align: center;
}

.section-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  margin: 20px 0 10px;
}

.section-head h2 {
  font-size: var(--font-caption-size);
  line-height: var(--font-caption-line);
  font-weight: 600;
  letter-spacing: 0.02em;
  color: var(--text-secondary);
}

.list {
  padding: 4px 16px;
}

.grade-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  min-height: 56px;
  padding: 12px 0;
  border-bottom: 1px solid var(--border);
}

.grade-row:last-child {
  border-bottom: none;
}

.grade-main {
  min-width: 0;
}

.grade-name {
  font-size: var(--font-body-sm-size);
  line-height: var(--font-body-sm-line);
  font-weight: var(--weight-medium);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.grade-meta {
  margin-top: 2px;
  font-size: var(--font-footnote-size);
  line-height: var(--font-footnote-line);
  color: var(--text-tertiary);
}

.grade-side {
  display: flex;
  flex-direction: column;
  align-items: flex-end;
  gap: 1px;
  flex-shrink: 0;
}

/* 分数不再一律用成功绿：60 分和 95 分同色等于没有信号。
   及格回到正文前景色，只有不及格才用危险色，颜色重新获得信息量。 */
.grade-score {
  font-size: 20px;
  font-weight: 700;
  line-height: 1.1;
  color: var(--text);
  letter-spacing: -0.01em;
  font-variant-numeric: tabular-nums;
}

.grade-score.failed {
  color: var(--danger);
}

.grade-point {
  font-size: 11px;
  color: var(--text-tertiary);
  font-variant-numeric: tabular-nums;
}

.list-error {
  margin-top: 14px;
  text-align: center;
}

.footnote {
  margin-top: 14px;
  text-align: center;
}

.sheet-mask {
  position: fixed;
  inset: 0;
  z-index: var(--z-sheet);
  display: flex;
  align-items: flex-end;
  justify-content: center;
  background: rgba(10, 12, 16, 0.42);
}

.sheet {
  width: 100%;
  max-width: 760px;
  max-height: 70vh;
  overflow-y: auto;
  background: var(--card);
  border-radius: var(--radius-lg) var(--radius-lg) 0 0;
  padding: 10px 16px calc(env(safe-area-inset-bottom) + 20px);
}

.sheet-grabber {
  display: block;
  width: 34px;
  height: 4px;
  margin: 0 auto 12px;
  border-radius: 2px;
  background: var(--border);
}

.sheet-title {
  margin-bottom: 8px;
  font-size: var(--font-h2-size);
  line-height: var(--font-h2-line);
  font-weight: var(--weight-semibold);
  text-align: center;
}

.sheet-tip {
  margin-top: 12px;
  font-size: var(--font-footnote-size);
  line-height: var(--font-footnote-line);
  color: var(--text-tertiary);
  text-align: center;
}

.sheet-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  width: 100%;
  min-height: 48px;
  padding: 12px 8px;
  border: 0;
  border-bottom: 1px solid var(--border);
  background: none;
  border-radius: var(--radius-sm);
  font-size: var(--font-body-sm-size);
  text-align: left;
  transition: background-color var(--dur-fast) var(--ease-standard);
}

.sheet-row:active {
  background: var(--card-muted);
}

.sheet-row:last-child {
  border-bottom: none;
}

.check {
  color: var(--brand);
  font-weight: var(--weight-bold);
}
</style>
