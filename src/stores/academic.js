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
  let gradesToken = 0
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
  function loadTerms(options = {}) {
    if (!options.force && termsRequest) return termsRequest
    const request = loadTermsInternal()
    termsRequest = request
    request
      .finally(() => {
        if (termsRequest === request) termsRequest = null
      })
      .catch(() => {})
    return request
  }

  async function loadTermsInternal() {
    const epoch = dataEpoch
    setError('terms', '')
    termsLoading.value = true
    try {
      const list = await api.getTerms()
      if (epoch !== dataEpoch) return
      terms.value = list
      currentTerm.value = list.find((item) => item.isCurrent) || list[0] || null
    } catch (err) {
      if (epoch !== dataEpoch) return
      setError('terms', err.message || '学期信息加载失败')
    } finally {
      if (epoch === dataEpoch) termsLoading.value = false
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

  async function loadGrades(term = currentTerm.value, options = {}) {
    const force = options.force === true
    const key = gradeCacheKey(term)
    if (
      !force &&
      grades.value &&
      gradesFetchedKey === key &&
      Date.now() - gradesFetchedAt < GRADES_FRESH_MS
    ) {
      return grades.value
    }
    const token = ++gradesToken
    gradesProgress.value = { done: 0, total: 0 }
    const loaded = grades.value
    // 切换学期或从「全部学期」切回单学期时先清掉旧数据，避免旧响应/旧缓存串台
    if (term && loaded && (loaded.all || (loaded.term && !sameTerm(loaded.term, term)))) {
      grades.value = null
      gradesOffline.value = false
      gradesCachedAt.value = ''
      gradesExpired.value = false
    }

    const cached = readDataCache(key, GRADES_TTL)
    if (!grades.value && cached?.data) {
      grades.value = cached.data
      gradesCachedAt.value = cached.cachedAt
      gradesExpired.value = cached.expired
    }

    gradesLoading.value = true
    setError('grades', '')
    try {
      const data = await api.getGrades(term)
      if (token !== gradesToken) return
      gradesFetchedKey = key
      gradesFetchedAt = Date.now()
      grades.value = data
      gradesOffline.value = false
      gradesExpired.value = false
      const cacheTime = writeDataCache(key, data)
      gradesCachedAt.value = data.fetchedAt || cacheTime
    } catch (err) {
      if (token !== gradesToken) return
      gradesFetchedAt = 0
      if (grades.value) {
        // 断网时保留缓存并标注来源，不把「有数据」误报成「暂无成绩」
        gradesOffline.value = true
        gradesExpired.value = Boolean(readDataCache(key, GRADES_TTL)?.expired)
      } else {
        setError('grades', err.message || '成绩加载失败')
      }
    } finally {
      if (token === gradesToken) gradesLoading.value = false
    }
  }

  async function loadAllGrades(termList = terms.value, options = {}) {
    const force = options.force === true
    const cacheKey = 'grades.all'
    if (
      !force &&
      grades.value &&
      gradesFetchedKey === cacheKey &&
      Date.now() - gradesFetchedAt < GRADES_FRESH_MS
    ) {
      return grades.value
    }
    const token = ++gradesToken
    grades.value = null
    gradesOffline.value = false
    gradesCachedAt.value = ''
    gradesExpired.value = false

    const cached = readDataCache(cacheKey, GRADES_TTL)
    if (cached?.data) {
      grades.value = cached.data
      gradesCachedAt.value = cached.cachedAt
      gradesExpired.value = cached.expired
    }

    gradesLoading.value = true
    gradesProgress.value = { done: 0, total: termList.length }
    setError('grades', '')
    try {
      const data = await api.getAllGrades(termList, {
        onProgress: (done, total) => {
          if (token === gradesToken) gradesProgress.value = { done, total }
        },
        isCancelled: () => token !== gradesToken
      })
      if (token !== gradesToken) return
      gradesFetchedKey = cacheKey
      gradesFetchedAt = Date.now()
      grades.value = data
      gradesOffline.value = false
      gradesExpired.value = false
      const cacheTime = writeDataCache(cacheKey, data)
      gradesCachedAt.value = data.fetchedAt || cacheTime
    } catch (err) {
      if (token !== gradesToken) return
      gradesFetchedAt = 0
      if (grades.value) {
        gradesOffline.value = true
        gradesExpired.value = Boolean(readDataCache(cacheKey, GRADES_TTL)?.expired)
      } else {
        setError('grades', err.message || '成绩加载失败')
      }
    } finally {
      if (token === gradesToken) {
        gradesLoading.value = false
        gradesProgress.value = { done: 0, total: 0 }
      }
    }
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

  async function loadEvaluations() {
    const epoch = dataEpoch
    const cached = readDataCache('evaluations', EVALUATIONS_TTL)
    if (cached?.data) {
      evaluations.value = cached.data
      evaluationsCachedAt.value = cached.cachedAt
      evaluationsExpired.value = cached.expired
    }
    evaluationsLoading.value = true
    setError('evaluations', '')
    try {
      const data = await api.getEvaluations()
      if (epoch !== dataEpoch) return
      evaluations.value = data
      evaluationsOffline.value = false
      evaluationsExpired.value = false
      const cacheTime = writeDataCache('evaluations', data)
      evaluationsCachedAt.value = data.fetchedAt || cacheTime
    } catch (err) {
      if (epoch !== dataEpoch) return
      if (evaluations.value) {
        evaluationsOffline.value = true
        evaluationsExpired.value = Boolean(readDataCache('evaluations', EVALUATIONS_TTL)?.expired)
      } else {
        setError('evaluations', err.message || '评教记录加载失败')
      }
    } finally {
      if (epoch === dataEpoch) evaluationsLoading.value = false
    }
  }

  async function loadCourseSelection() {
    const epoch = dataEpoch
    const cached = readDataCache('courseSelection', COURSE_SELECTION_TTL)
    if (cached?.data) {
      courseSelection.value = cached.data
      courseSelectionCachedAt.value = cached.cachedAt
      courseSelectionExpired.value = cached.expired
    }
    courseSelectionLoading.value = true
    setError('courseSelection', '')
    try {
      const data = await api.getCourseSelectionStatus()
      if (epoch !== dataEpoch) return
      courseSelection.value = data
      courseSelectionOffline.value = false
      courseSelectionExpired.value = false
      const cacheTime = writeDataCache('courseSelection', data)
      courseSelectionCachedAt.value = data.fetchedAt || cacheTime
    } catch (err) {
      if (epoch !== dataEpoch) return
      if (courseSelection.value) {
        courseSelectionOffline.value = true
        courseSelectionExpired.value = Boolean(
          readDataCache('courseSelection', COURSE_SELECTION_TTL)?.expired
        )
      } else {
        setError('courseSelection', err.message || '选课状态加载失败')
      }
    } finally {
      if (epoch === dataEpoch) courseSelectionLoading.value = false
    }
  }

  async function loadPortalNotices(options = {}) {
    const force = options.force === true
    if (!force && portalNotices.value && Date.now() - noticesFetchedAt < PORTAL_FRESH_MS) {
      return
    }
    const epoch = dataEpoch
    const cached = readPortalCache('notices.index', PORTAL_NOTICE_TTL)
    const cachedExpired = Boolean(cached?.expired)
    if (cached?.data) {
      portalNotices.value = cached.data
      portalNoticesCachedAt.value = cached.cachedAt
      portalNoticesExpired.value = cachedExpired
    }
    portalNoticesLoading.value = true
    setError('portalNotices', '')
    try {
      const data = await api.getPortalNotices()
      if (epoch !== dataEpoch) return
      noticesFetchedAt = Date.now()
      portalNotices.value = data
      portalNoticesOffline.value = false
      portalNoticesExpired.value = false
      portalNoticesCachedAt.value = data.fetchedAt || new Date().toISOString()
      writePortalCache('notices.index', data)
    } catch (err) {
      if (epoch !== dataEpoch) return
      noticesFetchedAt = 0
      if (portalNotices.value) {
        portalNoticesOffline.value = true
        portalNoticesExpired.value = cachedExpired
      } else {
        setError('portalNotices', err.message || '教务通知加载失败')
      }
    } finally {
      if (epoch === dataEpoch) portalNoticesLoading.value = false
    }
  }

  async function loadPortalNoticeList(options = {}) {
    const force = options.force === true
    if (!force && portalNoticeList.value && Date.now() - noticeListFetchedAt < PORTAL_FRESH_MS) {
      return
    }
    const epoch = dataEpoch
    const cached = readPortalCache('notices.list', PORTAL_NOTICE_TTL)
    const cachedExpired = Boolean(cached?.expired)
    if (cached?.data) {
      portalNoticeList.value = cached.data
      portalNoticeListCachedAt.value = cached.cachedAt
      portalNoticeListExpired.value = cachedExpired
    }
    portalNoticeListLoading.value = true
    setError('portalNoticeList', '')
    try {
      const data = await api.getPortalNoticeList()
      if (epoch !== dataEpoch) return
      noticeListFetchedAt = Date.now()
      portalNoticeList.value = data
      portalNoticeListOffline.value = false
      portalNoticeListExpired.value = false
      portalNoticeListCachedAt.value = data.fetchedAt || new Date().toISOString()
      writePortalCache('notices.list', data)
    } catch (err) {
      if (epoch !== dataEpoch) return
      noticeListFetchedAt = 0
      if (portalNoticeList.value) {
        portalNoticeListOffline.value = true
        portalNoticeListExpired.value = cachedExpired
      } else {
        setError('portalNoticeList', err.message || '教务通知加载失败')
      }
    } finally {
      if (epoch === dataEpoch) portalNoticeListLoading.value = false
    }
  }

  // 未阅与全部消息使用不同缓存键，避免「全部」覆盖首页未阅数据
  async function loadMessages(mode = 'unread', options = {}) {
    const epoch = dataEpoch
    const force = options.force === true
    const all = mode === 'all'
    const cacheKey = all ? 'messages.all' : 'messages'
    const target = all ? messagesAll : messages
    const loading = all ? messagesAllLoading : messagesLoading
    const offline = all ? messagesAllOffline : messagesOffline
    const cachedAt = all ? messagesAllCachedAt : messagesCachedAt
    const expired = all ? messagesAllExpired : messagesExpired
    const errorKey = all ? 'messagesAll' : 'messages'
    const lastFetchedAt = all ? messagesAllFetchedAt : messagesFetchedAt
    if (!force && target.value && Date.now() - lastFetchedAt < MESSAGES_FRESH_MS) {
      return
    }

    const cached = readDataCache(cacheKey, MESSAGES_TTL)
    if (cached?.data) {
      target.value = cached.data
      cachedAt.value = cached.cachedAt
      expired.value = cached.expired
    }
    loading.value = true
    setError(errorKey, '')
    try {
      const data = await api.getMessages(mode)
      if (epoch !== dataEpoch) return
      if (all) messagesAllFetchedAt = Date.now()
      else messagesFetchedAt = Date.now()
      target.value = data
      offline.value = false
      expired.value = false
      const cacheTime = writeDataCache(cacheKey, data)
      cachedAt.value = data.fetchedAt || cacheTime
    } catch (err) {
      if (epoch !== dataEpoch) return
      if (all) messagesAllFetchedAt = 0
      else messagesFetchedAt = 0
      if (target.value) {
        offline.value = true
        expired.value = Boolean(readDataCache(cacheKey, MESSAGES_TTL)?.expired)
      } else {
        setError(errorKey, err.message || '消息加载失败')
      }
    } finally {
      if (epoch === dataEpoch) loading.value = false
    }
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
    gradesToken += 1
    gradesProgress.value = { done: 0, total: 0 }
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
    loadEvaluations,
    loadCourseSelection,
    loadPortalNotices,
    loadPortalNoticeList,
    loadMessages,
    loadCourse,
    reset
  }
})
