import { defineStore } from 'pinia'
import { ref } from 'vue'
import { api } from '../api'
import { useChangesStore } from './changes'
import { PORTAL_NOTICE_TTL, readPortalCache, writePortalCache } from '../utils/portalCache'
import {
  COURSE_SELECTION_TTL,
  EVALUATIONS_TTL,
  GRADES_TTL,
  MESSAGES_TTL,
  readDataCache,
  writeDataCache
} from '../utils/dataCache'
import { isSessionBlocked } from '../utils/sessionState'

// 页面挂载时的数据新鲜期：避免每次切 Tab 都重新打网络；
// 下拉刷新、回前台、手动重试会显式传 force=true。
const SCHEDULE_FRESH_MS = 2 * 60 * 1000
const GRADES_FRESH_MS = 5 * 60 * 1000
const PORTAL_FRESH_MS = 2 * 60 * 1000
const MESSAGES_FRESH_MS = 2 * 60 * 1000

const EMPTY_ERRORS = {
  terms: '',
  schedule: '',
  grades: '',
  evaluations: '',
  courseSelection: '',
  portalNotices: '',
  portalNoticeList: '',
  messages: '',
  messagesAll: ''
}

function sameTerm(a, b) {
  if (!a || !b) return false
  return String(a.xnm) === String(b.xnm) && String(a.xqm) === String(b.xqm)
}

function scheduleKey(term) {
  const xnm = term?.xnm || ''
  const xqm = term?.xqm || ''
  return `${xnm}_${xqm}`
}

function gradeCacheKey(term) {
  return term ? `grades.${term.xnm}_${term.xqm}` : 'grades.current'
}

export const useAcademicStore = defineStore('academic', () => {
  const changes = useChangesStore()
  const terms = ref([])
  const currentTerm = ref(null)
  const schedule = ref(null)
  const grades = ref(null)
  // 全部学期成绩的加载进度；单学期加载时保持 0/0
  const gradesProgress = ref({ done: 0, total: 0 })
  const evaluations = ref(null)
  const courseSelection = ref(null)
  const portalNotices = ref(null)
  const portalNoticeList = ref(null)
  const messages = ref(null)
  const messagesAll = ref(null)

  // 各业务域独立的 loading，避免课表请求结束时把成绩/评教的加载态提前关掉
  const termsLoading = ref(false)
  const scheduleLoading = ref(false)
  const gradesLoading = ref(false)
  const evaluationsLoading = ref(false)
  const courseSelectionLoading = ref(false)
  const portalNoticesLoading = ref(false)
  const portalNoticeListLoading = ref(false)
  const messagesLoading = ref(false)
  const messagesAllLoading = ref(false)

  const portalNoticesOffline = ref(false)
  const portalNoticesCachedAt = ref('')
  const portalNoticesExpired = ref(false)
  const portalNoticeListOffline = ref(false)
  const portalNoticeListCachedAt = ref('')
  const portalNoticeListExpired = ref(false)
  const messagesOffline = ref(false)
  const messagesCachedAt = ref('')
  const messagesExpired = ref(false)
  const messagesAllOffline = ref(false)
  const messagesAllCachedAt = ref('')
  const messagesAllExpired = ref(false)
  const gradesOffline = ref(false)
  const gradesCachedAt = ref('')
  const gradesExpired = ref(false)
  const evaluationsOffline = ref(false)
  const evaluationsCachedAt = ref('')
  const evaluationsExpired = ref(false)
  const courseSelectionOffline = ref(false)
  const courseSelectionCachedAt = ref('')
  const courseSelectionExpired = ref(false)

  const course = ref(null)
  const courseLoading = ref(false)
  const courseError = ref('')
  const errors = ref({ ...EMPTY_ERRORS })

  let scheduleRequest = null
  let scheduleRequestKey = ''
  let scheduleToken = 0
  let gradesRequest = null
  // 账号代次：reset() 时 +1。没有独立 token 的业务域（评教/选课/通知/消息/学期）
  // 用它丢弃上一个账号残留的响应，避免退出后旧数据落进新会话首帧。
  let dataEpoch = 0
  // 各业务域最近一次「网络成功」的时间，用于判断挂载时是否还需要请求；reset 时归零
  let scheduleFetchedAt = 0
  let gradesFetchedAt = 0
  let gradesFetchedKey = ''
  let noticesFetchedAt = 0
  let noticeListFetchedAt = 0
  let messagesFetchedAt = 0
  let messagesAllFetchedAt = 0
  let termsRequest = null

  function setError(key, message) {
    errors.value = { ...errors.value, [key]: message }
  }

  // 学期列表在首页刷新与页面挂载时可能并发触发：共享同一个在途请求
  let termsToken = 0
  function loadTerms(options = {}) {
    if (!options.force && termsRequest) return termsRequest
    const request = loadTermsInternal(options, ++termsToken)
    termsRequest = request
    request
      .finally(() => {
        if (termsRequest === request) termsRequest = null
      })
      .catch(() => {})
    return request
  }

  async function loadTermsInternal(options, token) {
    const epoch = dataEpoch
    const stale = () => epoch !== dataEpoch || token !== termsToken
    setError('terms', '')
    termsLoading.value = true
    try {
      const list = await api.getTerms(options)
      if (stale()) return
      terms.value = list
      const next = list.find((item) => item.isCurrent) || list[0] || null
      // 不能把旧学期的课程按新日历显示，或让旧请求把当前学期改回去。
      if (scheduleRequest && scheduleRequestKey !== scheduleKey(next)) {
        scheduleToken += 1
        scheduleRequest = null
        scheduleRequestKey = ''
        scheduleLoading.value = false
      }
      if (schedule.value && !sameTerm(schedule.value.term, next)) {
        schedule.value = null
        scheduleFetchedAt = 0
        setError('schedule', '')
      }
      currentTerm.value = next
    } catch (err) {
      if (stale()) return
      setError('terms', err.message || '学期信息加载失败')
    } finally {
      if (!stale()) termsLoading.value = false
    }
  }

  async function initTerms() {
    if (terms.value.length) return
    await loadTerms()
  }

  async function loadSchedule(term = currentTerm.value, options = {}) {
    const force = options.force === true
    const target = term || currentTerm.value || schedule.value?.term || null
    if (
      !force &&
      schedule.value &&
      sameTerm(schedule.value.term, target) &&
      Date.now() - scheduleFetchedAt < SCHEDULE_FRESH_MS
    ) {
      return schedule.value
    }
    const key = scheduleKey(target)
    // 同学期的并发请求合并（force 与 soft 都已在途时不必再打一次网络）；
    // 不同学期的请求各自执行，旧响应由 token 丢弃
    if (scheduleRequest && scheduleRequestKey === key) return scheduleRequest

    const token = ++scheduleToken
    scheduleRequestKey = key
    scheduleLoading.value = true
    setError('schedule', '')
    const request = (async () => {
      try {
        // 走到这里说明需要刷新；API 层的 force=false 会直接回内存快照，不能用于这里
        const data = await api.getSchedule(target, { force: true })
        if (token !== scheduleToken) return undefined
        // offline 说明这次是接口失败后回退的旧课表，不能算新鲜数据
        scheduleFetchedAt = data?.offline ? 0 : Date.now()
        schedule.value = data
        if (data?.term) currentTerm.value = data.term
        // 显式忽略：对账失败已由队列内部兜底，这里不需要阻断课表展示
        void changes.applyFromSchedule(data)
        return data
      } catch (err) {
        if (token !== scheduleToken) return undefined
        // 失败后清掉新鲜标记，下次挂载或回前台会重新尝试
        scheduleFetchedAt = 0
        // 已有课表时，切换学期/强刷失败同样要标明当前展示的是旧数据，
        // 否则页面只剩一行错误，看不出课表是缓存（离线切学期时尤其明显）
        if (schedule.value && err?.network) {
          schedule.value = { ...schedule.value, offline: true }
        }
        setError('schedule', err.message || '课表加载失败')
        return undefined
      } finally {
        if (token === scheduleToken) {
          scheduleLoading.value = false
          scheduleRequest = null
          scheduleRequestKey = ''
        }
      }
    })()
    scheduleRequest = request
    return request
  }

  // 冷启动快照：把缓存课表先放进 store，首页首帧即可渲染，网络刷新随后覆盖
  function applySnapshotSchedule(data) {
    if (!data || !Array.isArray(data.sessions)) return
    schedule.value = data
    if (data.term) currentTerm.value = data.term
  }

  function loadGrades(term = currentTerm.value, options = {}) {
    return loadGradeTarget(term, null, options)
  }

  function loadAllGrades(termList = terms.value, options = {}) {
    return loadGradeTarget(null, termList, options)
  }

  function cancelGrades() {
    gradesRequest = null
    gradesLoading.value = false
    gradesProgress.value = { done: 0, total: 0 }
  }

  function loadGradeTarget(term, termList, options) {
    const all = Array.isArray(termList)
    const cacheKey = all ? 'grades.all' : gradeCacheKey(term)
    // 汇总包含没有成绩的学期，不能只根据非空 groups 判断缓存范围。
    const termKeys = all ? termList.map(scheduleKey).join(',') : ''
    const key = all ? `${cacheKey}:${termKeys}` : cacheKey
    const reusable = (data) => {
      if (!data || data.truncated || data.partial?.length) return false
      if (all) {
        return data.all && termKeys && data.termKeys === termKeys && Array.isArray(data.groups)
      }
      return !data.all && sameTerm(data.term, term) && Array.isArray(data.grades)
    }

    if (gradesRequest?.key === key) return gradesRequest.promise
    if (
      !gradesRequest &&
      !options.force &&
      gradesFetchedKey === key &&
      reusable(grades.value) &&
      Date.now() - gradesFetchedAt < GRADES_FRESH_MS
    ) {
      return Promise.resolve(grades.value)
    }

    // 在读缓存前更换在途请求，切换目标、卸载和 reset 都会使旧响应失效。
    const request = { key, promise: null }
    gradesRequest = request
    const isCancelled = () => gradesRequest !== request
    gradesFetchedKey = ''
    gradesFetchedAt = 0
    gradesLoading.value = true
    gradesProgress.value = { done: 0, total: all ? termList.length : 0 }
    setError('grades', '')
    const cached = readDataCache(cacheKey, GRADES_TTL)
    if (!reusable(grades.value)) {
      // 旧版只在发现条数不足时设置 true，缺少标记的快照无法证明分页已取完。
      grades.value = cached?.data?.truncated === false && reusable(cached.data) ? cached.data : null
      gradesCachedAt.value = grades.value ? cached.cachedAt : ''
      gradesExpired.value = Boolean(grades.value && cached.expired)
    }
    gradesOffline.value = false

    request.promise = (async () => {
      try {
        const data = all
          ? await api.getAllGrades(termList, {
              isCancelled,
              onProgress: (done, total) => {
                if (!isCancelled()) gradesProgress.value = { done, total }
              }
            })
          : await api.getGrades(term, { isCancelled })
        if (isCancelled()) return
        if (!all && term && !sameTerm(data.term, term)) {
          throw new Error('返回成绩与所选学期不一致，请重试')
        }
        const result = all ? { ...data, termKeys } : data
        grades.value = result
        gradesExpired.value = false
        gradesCachedAt.value = ''
        // 保留本次可见的明细，但不让残缺结果覆盖最近一次完整快照或命中新鲜期。
        if (reusable(result)) {
          gradesFetchedKey = key
          gradesFetchedAt = Date.now()
          const cacheTime = writeDataCache(cacheKey, { ...result, truncated: false })
          gradesCachedAt.value = result.fetchedAt || cacheTime
        }
      } catch (err) {
        if (isCancelled()) return
        if (grades.value) {
          gradesOffline.value = true
          gradesExpired.value = Boolean(cached?.expired)
        } else {
          setError('grades', err.message || '成绩加载失败')
        }
      } finally {
        if (!isCancelled()) cancelGrades()
      }
    })()
    return request.promise
  }

  // 课程详情优先用已加载的课表组装：只读态/断网时也能看缓存，
  // 且不必为「点开一门课」再打一次网络。只有课表里没有时才回退接口。
  function courseFromSchedule(id) {
    const courses = schedule.value?.courses
    if (!Array.isArray(courses)) return null
    const item = courses.find((entry) => String(entry.id) === String(id))
    if (!item) return null
    return {
      ...item,
      sessions: (schedule.value?.sessions || []).filter(
        (session) => String(session.courseId) === String(id)
      )
    }
  }

  async function loadCourse(id) {
    course.value = null
    courseError.value = ''
    const cached = courseFromSchedule(id)
    if (cached) {
      course.value = cached
      return
    }
    courseLoading.value = true
    try {
      course.value = (await api.getCourse(id)) || null
    } catch (err) {
      // 会话只读时接口守卫会直接拒绝；不要把它误报成「课程不存在」
      courseError.value = isSessionBlocked()
        ? '登录已过期，请重新登录后查看课程详情'
        : err?.message || '课程加载失败'
    } finally {
      courseLoading.value = false
    }
  }

  // 五个「缓存优先 → 网络覆盖 → 失败降级」的板块共用同一条流程。
  // 之前是五段复制的代码（每段 30~40 行），漏改一处就会出现「某板块忘了标 offline」这类问题；
  // 这里收敛成一份实现，各板块只提供自己的 state 与 fetcher。
  async function loadCachedResource({
    key,
    ttl,
    reader = readDataCache,
    writer = writeDataCache,
    target,
    loading,
    offline,
    cachedAt,
    expired,
    errorKey,
    fetcher,
    force = false,
    freshMs = 0,
    readFetchedAt = () => 0,
    writeFetchedAt = (/** @type {number} */ _timestamp) => {}
  }) {
    const epoch = dataEpoch
    if (!force && freshMs > 0 && target.value && Date.now() - readFetchedAt() < freshMs) return
    const cached = reader(key, ttl)
    const cachedExpired = Boolean(cached?.expired)
    if (cached?.data) {
      target.value = cached.data
      cachedAt.value = cached.cachedAt
      expired.value = cachedExpired
    }
    loading.value = true
    setError(errorKey, '')
    try {
      const data = await fetcher()
      if (epoch !== dataEpoch) return
      writeFetchedAt(Date.now())
      target.value = data
      offline.value = false
      expired.value = false
      const cacheTime = writer(key, data)
      cachedAt.value = data.fetchedAt || cacheTime
    } catch (err) {
      if (epoch !== dataEpoch) return
      writeFetchedAt(0)
      if (target.value) {
        // 断网时保留缓存并标注来源，不把「有数据」误报成「暂无数据」
        offline.value = true
        expired.value = Boolean(reader(key, ttl)?.expired)
      } else {
        setError(errorKey, err.message || '数据加载失败')
      }
    } finally {
      if (epoch === dataEpoch) loading.value = false
    }
  }

  async function loadEvaluations() {
    return loadCachedResource({
      key: 'evaluations.v2',
      ttl: EVALUATIONS_TTL,
      target: evaluations,
      loading: evaluationsLoading,
      offline: evaluationsOffline,
      cachedAt: evaluationsCachedAt,
      expired: evaluationsExpired,
      errorKey: 'evaluations',
      fetcher: () => api.getEvaluations()
    })
  }

  async function loadCourseSelection() {
    return loadCachedResource({
      key: 'courseSelection',
      ttl: COURSE_SELECTION_TTL,
      target: courseSelection,
      loading: courseSelectionLoading,
      offline: courseSelectionOffline,
      cachedAt: courseSelectionCachedAt,
      expired: courseSelectionExpired,
      errorKey: 'courseSelection',
      fetcher: () => api.getCourseSelectionStatus()
    })
  }

  async function loadPortalNotices(options = {}) {
    return loadCachedResource({
      key: 'notices.index',
      ttl: PORTAL_NOTICE_TTL,
      reader: readPortalCache,
      writer: writePortalCache,
      target: portalNotices,
      loading: portalNoticesLoading,
      offline: portalNoticesOffline,
      cachedAt: portalNoticesCachedAt,
      expired: portalNoticesExpired,
      errorKey: 'portalNotices',
      fetcher: () => api.getPortalNotices(),
      force: options.force === true,
      freshMs: PORTAL_FRESH_MS,
      readFetchedAt: () => noticesFetchedAt,
      writeFetchedAt: (value) => {
        noticesFetchedAt = value
      }
    })
  }

  async function loadPortalNoticeList(options = {}) {
    return loadCachedResource({
      key: 'notices.list',
      ttl: PORTAL_NOTICE_TTL,
      reader: readPortalCache,
      writer: writePortalCache,
      target: portalNoticeList,
      loading: portalNoticeListLoading,
      offline: portalNoticeListOffline,
      cachedAt: portalNoticeListCachedAt,
      expired: portalNoticeListExpired,
      errorKey: 'portalNoticeList',
      fetcher: () => api.getPortalNoticeList(),
      force: options.force === true,
      freshMs: PORTAL_FRESH_MS,
      readFetchedAt: () => noticeListFetchedAt,
      writeFetchedAt: (value) => {
        noticeListFetchedAt = value
      }
    })
  }

  // 未阅与全部消息使用不同缓存键，避免「全部」覆盖首页未阅数据
  async function loadMessages(mode = 'unread', options = {}) {
    const all = mode === 'all'
    return loadCachedResource({
      key: all ? 'messages.all' : 'messages',
      ttl: MESSAGES_TTL,
      target: all ? messagesAll : messages,
      loading: all ? messagesAllLoading : messagesLoading,
      offline: all ? messagesAllOffline : messagesOffline,
      cachedAt: all ? messagesAllCachedAt : messagesCachedAt,
      expired: all ? messagesAllExpired : messagesExpired,
      errorKey: all ? 'messagesAll' : 'messages',
      fetcher: () => api.getMessages(mode),
      force: options.force === true,
      freshMs: MESSAGES_FRESH_MS,
      readFetchedAt: () => (all ? messagesAllFetchedAt : messagesFetchedAt),
      writeFetchedAt: (value) => {
        if (all) messagesAllFetchedAt = value
        else messagesFetchedAt = value
      }
    })
  }
  function reset() {
    terms.value = []
    currentTerm.value = null
    schedule.value = null
    grades.value = null
    evaluations.value = null
    courseSelection.value = null
    portalNotices.value = null
    portalNoticeList.value = null
    messages.value = null
    messagesAll.value = null
    termsLoading.value = false
    scheduleLoading.value = false
    gradesLoading.value = false
    evaluationsLoading.value = false
    courseSelectionLoading.value = false
    portalNoticesLoading.value = false
    portalNoticeListLoading.value = false
    messagesLoading.value = false
    messagesAllLoading.value = false
    portalNoticesOffline.value = false
    portalNoticesCachedAt.value = ''
    portalNoticesExpired.value = false
    portalNoticeListOffline.value = false
    portalNoticeListCachedAt.value = ''
    portalNoticeListExpired.value = false
    messagesOffline.value = false
    messagesCachedAt.value = ''
    messagesExpired.value = false
    messagesAllOffline.value = false
    messagesAllCachedAt.value = ''
    messagesAllExpired.value = false
    gradesOffline.value = false
    gradesCachedAt.value = ''
    gradesExpired.value = false
    evaluationsOffline.value = false
    evaluationsCachedAt.value = ''
    evaluationsExpired.value = false
    courseSelectionOffline.value = false
    courseSelectionCachedAt.value = ''
    courseSelectionExpired.value = false
    course.value = null
    courseLoading.value = false
    courseError.value = ''
    scheduleRequest = null
    scheduleRequestKey = ''
    termsRequest = null
    scheduleToken += 1
    cancelGrades()
    scheduleFetchedAt = 0
    gradesFetchedAt = 0
    gradesFetchedKey = ''
    noticesFetchedAt = 0
    noticeListFetchedAt = 0
    messagesFetchedAt = 0
    messagesAllFetchedAt = 0
    dataEpoch += 1
    errors.value = { ...EMPTY_ERRORS }
  }

  return {
    terms,
    currentTerm,
    schedule,
    grades,
    gradesProgress,
    evaluations,
    courseSelection,
    portalNotices,
    portalNoticeList,
    messages,
    messagesAll,
    termsLoading,
    scheduleLoading,
    gradesLoading,
    evaluationsLoading,
    courseSelectionLoading,
    portalNoticesLoading,
    portalNoticeListLoading,
    messagesLoading,
    messagesAllLoading,
    portalNoticesOffline,
    portalNoticesCachedAt,
    portalNoticesExpired,
    portalNoticeListOffline,
    portalNoticeListCachedAt,
    portalNoticeListExpired,
    messagesOffline,
    messagesCachedAt,
    messagesExpired,
    messagesAllOffline,
    messagesAllCachedAt,
    messagesAllExpired,
    gradesOffline,
    gradesCachedAt,
    gradesExpired,
    evaluationsOffline,
    evaluationsCachedAt,
    evaluationsExpired,
    courseSelectionOffline,
    courseSelectionCachedAt,
    courseSelectionExpired,
    course,
    courseLoading,
    courseError,
    errors,
    initTerms,
    loadTerms,
    loadSchedule,
    applySnapshotSchedule,
    loadGrades,
    loadAllGrades,
    cancelGrades,
    loadEvaluations,
    loadCourseSelection,
    loadPortalNotices,
    loadPortalNoticeList,
    loadMessages,
    loadCourse,
    reset
  }
})
