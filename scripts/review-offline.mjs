// 教务助手 2.2.7 / 7aa8af4 · 仓库根目录执行 node "脚本绝对路径"
// 仅本地模拟：不连校方系统、不需要账号、不写项目。只加载当前目录已安装的依赖。
// 0 = 全部符合预期；1 = 存在不符合预期的结果；2 = 模拟前提不满足或脚本出错。
import { Buffer } from 'node:buffer'
import { createRequire } from 'node:module'
import { resolve } from 'node:path'
import { existsSync } from 'node:fs'
import { isDeepStrictEqual } from 'node:util'
if (!existsSync('src/api/zf.js')) {
  console.error('请先进入项目根目录')
  process.exit(2)
}
const localRequire = createRequire(resolve('package.json'))
const { build } = localRequire('esbuild')
globalThis.fetch = async () => {
  throw Error('External requests disabled in this review')
}
const entry = [
  "export { createPinia, setActivePinia } from 'pinia'",
  "export { useAuthStore } from './src/stores/auth.js'",
  "export { useAcademicStore } from './src/stores/academic.js'",
  "export { ZfAcademicApi, mapEvaluations } from './src/api/zf.js'",
  "export { setAcademicApi } from './src/api/index.js'",
  "export { readPortalCache, writePortalCache } from './src/utils/portalCache.js'",
  "export { pruneLocalData } from './src/utils/retention.js'",
  "export { ensureSecureCache } from './src/utils/secureCache.js'",
  "export { buildFeedbackBody } from './src/utils/feedback.js'",
  "export { buildWidgetPayload, currentWeekOf } from './src/widget/payload.js'",
  "export { getWeekNumber } from './src/utils/date.js'"
].join(';\n')
const bridge = [
  'export const authGet = async (url) => globalThis.reply(url), authPost = authGet',
  'export const isDebugBuild = async () => false, loginWithSso = async () => ({cookieHeader: globalThis.identity})',
  'export const setAuthCookies = async (v) => { globalThis.saved = v }, clearAuthCookies = async () => { globalThis.saved = null }',
  'export const clearPublicDownloads = async () => {}, clearAuthDownloads = async () => {}, clearSsoSession = async () => {}, setKeepAlive = async () => {}',
  "export const silentRelogin = async () => ({ok:false,reason:'no-ticket'}), loadAuthCookies = async () => ({restored:!!globalThis.saved})"
].join(';\n')
const bundle = await build({
  stdin: { contents: entry, resolveDir: process.cwd() },
  bundle: true,
  write: false,
  platform: 'node',
  format: 'esm',
  define: { 'process.env.NODE_ENV': JSON.stringify('production') },
  plugins: [
    {
      name: 'fake-bridge',
      setup(ctx) {
        ctx.onLoad({ filter: /nativeHttp\.js$/ }, () => ({ contents: bridge, loader: 'js' }))
      }
    }
  ]
})
const url =
  'data:text/javascript;base64,' + Buffer.from(bundle.outputFiles[0].contents).toString('base64')
const ok = (id) => ({ status: 200, body: JSON.stringify({ xsxx: { XH: id, XM: id }, kbList: [] }) })
const offline = async () => {
  throw Error('offline')
}
const expired = async () => ({ status: 401, body: '' })
function check(condition, info) {
  if (!condition) throw Error(info)
}
function storage() {
  return Object.create({
    getItem(k) {
      return this[k] ?? null
    },
    setItem(k, v) {
      this[k] = String(v)
    },
    removeItem(k) {
      delete this[k]
    },
    key(i) {
      return Object.keys(this)[i]
    },
    get length() {
      return Object.keys(this).length
    }
  })
}
const termA = { xnm: '2025', xqm: '3', label: '2025' },
  termB = { xnm: '2024', xqm: '3', label: '2024' }
const term = { xnm: '2026', xqm: '3', startDate: '2026-08-31' }
let failures = 0,
  errors = 0,
  total = 0
async function scenario(id, name, expected, run) {
  total++
  try {
    globalThis.localStorage = storage()
    globalThis.saved = null
    globalThis.reply = offline
    // 每项重载打包模块，隔离会话守卫、Pinia 和请求状态。
    const m = await import(url + '#' + id)
    function stores() {
      m.setActivePinia(m.createPinia())
      return { auth: m.useAuthStore(), ac: m.useAcademicStore() }
    }
    const { auth, ac } = stores()
    const snap = () => new m.ZfAcademicApi().applySnapshot()?.id ?? null
    async function login(who) {
      globalThis.identity = who
      globalThis.reply = async () => ok(who)
      await auth.loginWithSso()
      check(auth.user?.id === who, 'login fixture failed')
    }
    async function enterReadOnly() {
      await login('A')
      await ac.loadSchedule(null, { force: true })
      m.writePortalCache('notices.index', { items: [{ title: 'A-only' }] })
      globalThis.reply = expired
      await ac.loadMessages()
      check(auth.sessionExpired && snap() === 'A', 'read-only fixture failed')
    }
    const actual = await run({ m, auth, ac, snap, login, enterReadOnly, stores })
    const passed = isDeepStrictEqual(actual, expected)
    if (!passed) failures++
    console.log(passed ? 'PASS' : 'FAIL', id, name, JSON.stringify({ expected, actual }))
  } catch (e) {
    errors++
    console.error('ERROR', id, name, String(e.message).slice(0, 180))
  }
}

await scenario(
  'R01',
  '换号中断：B 会话不能激活 A 身份',
  false,
  async ({ auth, enterReadOnly, stores }) => {
    await enterReadOnly()
    globalThis.identity = 'B'
    globalThis.reply = offline
    let interrupted = false
    try {
      await auth.loginWithSso()
    } catch (e) {
      interrupted = !!e.network
    }
    check(interrupted, 'expected network error')
    const cold = stores().auth
    await cold.bootstrap()
    return globalThis.saved === 'B' && cold.user?.id === 'A' && !cold.sessionExpired
  }
)
await scenario('R02', 'B 断网后不能读 A 通知', false, async ({ enterReadOnly, login, ac }) => {
  await enterReadOnly()
  await login('B')
  globalThis.reply = offline
  await ac.loadPortalNotices()
  return ac.portalNotices?.items?.[0]?.title === 'A-only'
})
await scenario('R03', 'A 的迟到 401 不影响 B', ['B', false, 'B'], async ({ auth, ac, login }) => {
  await login('A')
  let done
  globalThis.reply = () =>
    new Promise((r) => {
      done = r
    })
  const pending = ac.loadSchedule(null, { force: true })
  await auth.logout()
  await login('B')
  done(await expired())
  await pending
  return [auth.user?.id, auth.sessionExpired, globalThis.saved]
})
await scenario('R04', '登出后迟到成功不能恢复快照', null, async ({ auth, ac, login, snap }) => {
  await login('A')
  let done
  globalThis.reply = () =>
    new Promise((r) => {
      done = r
    })
  const pending = ac.loadSchedule(null, { force: true })
  await auth.logout()
  check(!snap(), 'cleanup failed')
  done(ok('A'))
  await pending
  return snap()
})
await scenario('R06', '第八天门户缓存应已删除', false, async ({ m, enterReadOnly, stores }) => {
  await enterReadOnly()
  const old = Date.now() - 8 * 86400000
  localStorage.setItem('jiaowu.session.expiredAt', old)
  for (const k of Object.keys(localStorage).filter((k) => k.includes('portal.v1'))) {
    const item = JSON.parse(localStorage[k])
    item.cachedAt = new Date(old).toISOString()
    localStorage[k] = JSON.stringify(item)
  }
  await m.ensureSecureCache()
  m.pruneLocalData()
  await stores().auth.bootstrap()
  return !!m.readPortalCache('notices.index', 0)?.data
})
await scenario('R08', '切回 2025 后显示学期', ['2025', '2025'], async ({ m, ac }) => {
  const z = new m.ZfAcademicApi()
  z.term = termA
  m.setAcademicApi(z)
  const data = (term) => ({ term, grades: [{ courseName: term.xnm }] })
  z.getGrades = async (term) => data(term)
  await ac.loadGrades(termB)
  await ac.loadGrades(termA)
  let done
  z.getGrades = (term) =>
    term === termB
      ? new Promise((r) => {
          done = () => r(data(term))
        })
      : Promise.resolve(data(term))
  const pending = ac.loadGrades(termB, { force: true })
  await ac.loadGrades(termA)
  const first = ac.grades?.term?.xnm
  done()
  await pending
  return [first, ac.grades?.term?.xnm]
})
await scenario('R09', '三页成绩的门数、学分与 GPA', [21, 21, 2.1], async ({ m }) => {
  const z = new m.ZfAcademicApi()
  z.term = termA
  z.fetchGradesPage = async (_, page) => ({
    totalResult: 21,
    totalPage: 3,
    items: Array.from({ length: page === 3 ? 1 : 10 }, (_, i) => ({
      key: page + '-' + i,
      kcmc: 'G' + i,
      xf: '1',
      jd: page === 3 ? '4' : '2'
    }))
  })
  const { summary: s } = await z.getAllGrades([termA])
  return [s.count, s.totalCredits, s.gpa]
})
await scenario('R10', '未提交不能显示为已提交', false, async ({ m }) => {
  return m.mapEvaluations({ items: [{ kcmc: '测试课', tjzt: '0', tjztmc: '未提交' }] }).items[0]
    .submitted
})
await scenario('R11', '周日查明天的课应取下一周', 'B', async ({ m }) => {
  const courses = ['A', 'B'].map((id) => ({ id, name: id }))
  const sessions = courses.map(({ id }, i) => ({
    courseId: id,
    weekday: 1,
    startSection: 1,
    endSection: 1,
    weeks: [i + 1]
  }))
  const p = m.buildWidgetPayload({
    user: { name: 'test' },
    currentTerm: term,
    schedule: { term, courses, sessions },
    now: new Date(2026, 8, 6, 18)
  })
  check(p.nextWeek.items[0].name === 'B', 'next week fixture failed')
  return p.next?.name
})
await scenario('R13', '强制刷新学期列表能接受新学期', '12', async ({ m, ac }) => {
  const z = new m.ZfAcademicApi()
  z.term = term
  m.setAcademicApi(z)
  let quarter = '3'
  z.fetchTerms = async () => [{ ...term, xqm: quarter, isCurrent: true }]
  await ac.loadTerms()
  quarter = '12'
  await ac.loadTerms({ force: true })
  return ac.currentTerm?.xqm
})
await scenario('R14', '首次登录后立即离线仍有快照', 'A', async ({ login, snap, ac }) => {
  await login('A')
  globalThis.reply = offline
  await ac.initTerms()
  await ac.loadSchedule()
  return snap()
})
await scenario('R16', '第 21 周首页与组件周次应一致', [21, 21], async ({ m }) => {
  const day = new Date(2027, 0, 18, 12)
  return [m.getWeekNumber(term.startDate, day), m.currentWeekOf(term, day)]
})
await scenario('R29', '长诊断不能截掉联系方式', true, async ({ m }) => {
  const contact = 'test@example.invalid'
  return m
    .buildFeedbackBody({ description: 'd'.repeat(2000), diagnostics: 'e'.repeat(4200), contact })
    .includes(contact)
})
console.log({ total, failures, errors })
process.exitCode = errors ? 2 : failures ? 1 : 0
