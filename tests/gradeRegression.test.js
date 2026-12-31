import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createApp, nextTick } from 'vue'
import { createPinia, setActivePinia } from 'pinia'
import { resetAcademicApi, setAcademicApi } from '../src/api'
import { mapEvaluations, mapGrades, ZfAcademicApi } from '../src/api/zf'
import { useAcademicStore } from '../src/stores/academic'
import { GRADES_TTL, readDataCache, writeDataCache } from '../src/utils/dataCache'
import Grades from '../src/views/Grades.vue'

const a = { xnm: '2025', xqm: '3', label: '2025 学期' }
const b = { xnm: '2024', xqm: '3', label: '2024 学期' }
const rows = (page, length = 1) =>
  Array.from({ length }, (_, i) => ({
    key: `${page}-${i}`,
    kcmc: `课程${page}-${i}`,
    xf: '1',
    jd: page === 3 ? '4' : '2'
  }))
const data = (term) => mapGrades({ items: rows(term.xnm) }, term)
let api, store, pinia
beforeEach(() => {
  localStorage.clear()
  pinia = createPinia()
  setActivePinia(pinia)
  api = new ZfAcademicApi()
  api.term = a
  setAcademicApi(api)
  store = useAcademicStore()
  store.terms = [a, b]
  store.currentTerm = a
})
afterEach(() => {
  resetAcademicApi()
  localStorage.clear()
})

describe('成绩完整性', () => {
  it.each(['3', undefined])('按页数 %s 或总条数取完服务端小页，再汇总', async (totalPage) => {
    api.fetchGradesPage = vi.fn(async (_, page) => ({
      totalPage,
      totalResult: '21',
      items: rows(page, page === 3 ? 1 : 10)
    }))
    const result = await api.getAllGrades([a])
    expect(api.fetchGradesPage).toHaveBeenCalledTimes(3)
    expect(result.summary).toEqual({ count: 21, totalCredits: 21, gpa: 2.1 })
  })

  it.each([
    ['超过页数上限', 21, undefined, (page) => rows(page), 20],
    ['中途空页', 3, undefined, (page) => (page === 2 ? [] : rows(page)), 2],
    ['重复页', 3, 3, () => rows(1), 2],
    ['末页重复且总数未知', 2, undefined, () => rows(1), 2],
    ['去重后数量不符', 2, 4, (page) => [...rows(page), ...rows(0)], 2],
    ['有记录但无法展示', 1, 1, () => [{ kcmc: '' }], 1]
  ])('%s：不把残缺成绩汇总为 GPA', async (_, totalPage, totalResult, pageItems, calls) => {
    api.fetchGradesPage = vi.fn(async (_, page) => ({
      totalPage,
      totalResult,
      items: pageItems(page)
    }))
    expect(await api.getGrades(a)).toMatchObject({ truncated: true, summary: null })
    expect(api.fetchGradesPage).toHaveBeenCalledTimes(calls)
    expect(await api.getAllGrades([a])).toMatchObject({ truncated: true, summary: null })
  })

  it('全部失败时明确报错，而不是返回空成绩', async () => {
    api.getGrades = vi.fn().mockRejectedValue(new Error('服务异常'))
    await expect(api.getAllGrades([a, b])).rejects.toThrow('服务异常')
  })
})

describe('成绩缓存与请求目标', () => {
  it('同一目标共用请求；取消后不再翻页和写缓存', async () => {
    let done
    api.fetchGradesPage = vi.fn(
      () =>
        new Promise((resolve) => {
          done = resolve
        })
    )
    const first = store.loadGrades(a)
    const second = store.loadGrades(a)
    store.cancelGrades()
    done({ items: rows(1), totalPage: 3, totalResult: 3 })
    await Promise.all([first, second])
    expect(api.fetchGradesPage).toHaveBeenCalledTimes(1)
    expect(store.gradesLoading).toBe(false)
    expect(store.grades).toBeNull()
    expect(readDataCache('grades.2025_3', GRADES_TTL)).toBeNull()
  })

  it('旧快照缺少可验证的完整性标记或学期范围时，不显示未经校验的 GPA', async () => {
    writeDataCache('grades.2025_3', { ...data(a), truncated: undefined })
    writeDataCache('grades.all', { all: true, groups: [], summary: data(a).summary })
    api.getGrades = vi.fn().mockRejectedValue(new Error('断网'))
    await store.loadGrades(a)
    expect(store.grades).toBeNull()
    await store.loadAllGrades()
    expect(store.grades).toBeNull()
    expect(store.errors.grades).toContain('断网')
  })

  it('切回新鲜学期，不能复用另一学期的缓存，也不能被迟到响应覆盖', async () => {
    api.getGrades = vi.fn(async (term) => data(term))
    await store.loadGrades(b)
    await store.loadGrades(a)
    let done
    api.getGrades.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          done = resolve
        })
    )
    const pending = store.loadGrades(b, { force: true })
    expect(store.grades.term).toEqual(b)
    await store.loadGrades(a)
    expect(store.grades.term).toEqual(a)
    done(data(b))
    await pending
    expect(store.grades.term).toEqual(a)
  })

  it('单学期和全部学期切换后，迟到的汇总不再覆盖当前学期', async () => {
    api.getGrades = vi.fn(async (term) => data(term))
    await store.loadAllGrades()
    await store.loadGrades(a)
    let done
    api.getAllGrades = vi.fn(
      () =>
        new Promise((resolve) => {
          done = resolve
        })
    )
    const pending = store.loadAllGrades()
    expect(store.grades.all).toBe(true)
    await store.loadGrades(a)
    done({ all: true, groups: [] })
    await pending
    expect(store.grades.term).toEqual(a)
    expect(store.gradesProgress).toEqual({ done: 0, total: 0 })
  })

  it('汇总覆盖的学期变化后，不能复用上一次汇总', async () => {
    api.getGrades = vi.fn(async (term) => data(term))
    await store.loadAllGrades([a])
    await store.loadAllGrades([a, b])
    expect(store.grades.groups).toHaveLength(2)
  })

  it('部分失败不覆盖完整快照，也不抑制重试；断网可恢复完整快照', async () => {
    api.getGrades = vi.fn(async (term) => data(term))
    await store.loadAllGrades()
    const cached = readDataCache('grades.all', GRADES_TTL)
    api.getGrades.mockRejectedValueOnce(new Error('失败'))
    await store.loadAllGrades(undefined, { force: true })
    expect(store.grades.partial).toHaveLength(1)
    expect(store.grades.summary).toBeNull()
    expect(readDataCache('grades.all', GRADES_TTL)).toEqual(cached)
    api.getGrades.mockRejectedValue(new Error('断网'))
    await store.loadAllGrades()
    expect(store.gradesOffline).toBe(true)
    expect(store.grades.groups).toHaveLength(2)
  })

  it('丢弃学期不符的旧缓存，单学期截断也不落盘', async () => {
    const key = 'grades.2025_3'
    writeDataCache(key, { ...data(b), truncated: false })
    api.getGrades = vi.fn().mockRejectedValueOnce(new Error('断网'))
    await store.loadGrades(a)
    expect(store.grades).toBeNull()
    api.getGrades
      .mockResolvedValueOnce(data(a))
      .mockResolvedValueOnce({ ...data(a), truncated: true, summary: null })
    await store.loadGrades(a)
    const cached = readDataCache(key, GRADES_TTL)
    await store.loadGrades(a, { force: true })
    expect(store.grades.truncated).toBe(true)
    expect(readDataCache(key, GRADES_TTL)).toEqual(cached)
  })
})

describe('成绩页', () => {
  it('单学期缺页时可看明细，重试取全后再展示 GPA', async () => {
    api.fetchGradesPage = vi
      .fn()
      .mockResolvedValueOnce({ totalResult: 2, totalPage: 1, items: rows(1) })
      .mockResolvedValueOnce({ totalResult: 2, totalPage: 1, items: rows(1, 2) })
    const root = document.createElement('div')
    const app = createApp(Grades).use(pinia)
    try {
      app.mount(root)
      await vi.waitFor(() => expect(root.textContent).toContain('成绩不完整'))
      expect(root.querySelectorAll('.grade-row')).toHaveLength(1)
      expect(root.querySelector('.summary')).toBeNull()
      root.querySelector('.retry').click()
      await vi.waitFor(() => expect(root.querySelectorAll('.grade-row')).toHaveLength(2))
      expect(root.querySelector('.summary')).not.toBeNull()
    } finally {
      app.unmount()
    }
  })

  it('未取得学期且首次查询失败，重试后同步恢复学期标题和明细', async () => {
    store.currentTerm = null
    store.terms = []
    vi.spyOn(store, 'initTerms').mockResolvedValue(undefined)
    api.getGrades = vi
      .fn()
      .mockRejectedValueOnce(new Error('服务异常'))
      .mockResolvedValueOnce(data(a))
    const root = document.createElement('div')
    const app = createApp(Grades).use(pinia)
    try {
      app.mount(root)
      await vi.waitFor(() => expect(root.textContent).toContain('服务异常'))
      root.querySelector('.empty-action').click()
      await vi.waitFor(() =>
        expect(root.querySelector('.term-label').textContent).toContain(a.label)
      )
      expect(root.textContent).toContain('课程2025')
    } finally {
      app.unmount()
    }
  })

  it.each([0, 1])(
    '成功 %i 条、另一学期失败：明确提示可重试，不显示完整汇总或确定空态',
    async (count) => {
      api.getGrades = vi.fn(async (term) => {
        if (term.xnm === b.xnm) throw new Error('加载失败')
        return mapGrades({ items: rows(1, count) }, term)
      })
      const root = document.createElement('div')
      const app = createApp(Grades).use(pinia)
      try {
        app.mount(root)
        await vi.waitFor(() => expect(store.grades?.term).toEqual(a))
        root.querySelector('.term-pill').click()
        await nextTick()
        root.querySelector('.sheet-row').click()
        await vi.waitFor(() => expect(store.grades?.partial).toHaveLength(1))
        expect(root.textContent).toContain('部分学期加载失败')
        expect(root.textContent).not.toContain('该账号还没有任何学期成绩')
        expect(root.querySelector('.summary')).toBeNull()
        expect(root.querySelectorAll('.grade-row')).toHaveLength(count)
        api.getGrades.mockImplementation(async (term) => data(term))
        const retry = [...root.querySelectorAll('button')].find((el) => el.textContent === '重试')
        expect(retry).toBeDefined()
        retry.click()
        await vi.waitFor(() => expect(root.querySelectorAll('.grade-row')).toHaveLength(2))
        expect(root.querySelector('.summary')).not.toBeNull()
      } finally {
        app.unmount()
      }
    }
  )

  it('重挂载的首帧不混用旧学期明细，离开后不再发起或提交查询', async () => {
    store.grades = data(b)
    api.getGrades = vi.fn(async (term) => data(term))
    const root = document.createElement('div')
    const app = createApp(Grades).use(pinia)
    app.mount(root)
    try {
      expect(root.textContent).not.toContain('课程2024')
    } finally {
      app.unmount()
    }
    await nextTick()
    await nextTick()
    expect(api.getGrades).not.toHaveBeenCalled()
  })
})

it.each([
  [0, '未提交', false, '未提交'],
  ['0', '已提交', false, '未提交'],
  ['1', '未提交', true, '已提交'],
  [undefined, '未提交', false, '未提交'],
  [undefined, '待提交', false, '待提交'],
  [undefined, '已提交', true, '已提交'],
  [undefined, '提交', true, '已提交']
])('评教状态码 %s 优先于文案 %s', (tjzt, tjztmc, submitted, status) => {
  const result = mapEvaluations({ items: [{ kcmc: '课程 A', tjzt, tjztmc }] })
  expect(result.items[0]).toMatchObject({ submitted, status })
})
