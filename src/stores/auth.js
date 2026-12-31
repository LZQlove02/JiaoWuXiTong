import { defineStore } from 'pinia'
import { computed, ref } from 'vue'
import { resetAcademicApi, setAcademicApi } from '../api'
import { ZfAcademicApi } from '../api/zf'
import {
  clearAuthCookies,
  clearAuthDownloads,
  clearPublicDownloads,
  clearSsoSession,
  loadAuthCookies,
  setKeepAlive
} from '../api/nativeHttp'
import { clearScheduleChange } from '../native/scheduleChangeBridge'
import { clearCrashLog } from '../native/supportBridge'
import { notifySessionExpired, setSessionExpiredHandler } from '../utils/sessionExpiry'
import {
  assertSessionVersion,
  invalidateSessionRequests,
  sessionVersion,
  setSessionBlockCheck
} from '../utils/sessionState'
import { clearPersonalCaches } from '../utils/retention'
import { clearWidgetNow } from '../widget/sync'
import { useAcademicStore } from './academic'
import { useChangesStore } from './changes'
import { ensureSecureCache } from '../utils/secureCache'
import { apiError } from '../utils/apiError'

const RESTORE_TIMEOUT_MS = 15000
// 本机存有会话但解密暂时失败时，给 Keystore 一次重试机会
const SESSION_PENDING_RETRY_MS = 600
// 连续多少次冷启动都读不出会话后，按不可用处理，避免永久停在离线快照
const MAX_PENDING_FAILURES = 3
const PENDING_FAILURES_KEY = 'jiaowu.session.pendingFailures'
// 票据确认失效的时间点：冷启动时据此把快照当作只读缓存续上，而不是每次回登录页
const EXPIRED_AT_KEY = 'jiaowu.session.expiredAt'
const EXPIRED_REASON_KEY = 'jiaowu.session.expiredReason'
// 只说「上次的课表还能看」的话，7 天足够；再久属过期处理，直接丢弃
const READ_ONLY_TTL_MS = 7 * 24 * 60 * 60 * 1000
// 静默换票的超时与失败冷却：避免弱网或票据失效时反复拉起隐藏页面。
// 冷启动时 TLS 预检、CAS 跳转与教务首页加载都需要时间，6 秒容易误判
const SILENT_RELOGIN_TIMEOUT_MS = 12000
const SILENT_RELOGIN_COOLDOWN_MS = 5 * 60 * 1000
// 网络/超时类失败只做短冷却，避免弱网刚恢复时被 5 分钟冷却挡住
const SILENT_RELOGIN_TRANSIENT_COOLDOWN_MS = 30 * 1000
// 只有这些原因代表票据或会话已不可恢复，才清空本机会话与缓存
const DEFINITIVE_SILENT_FAILURES = new Set([
  'no-ticket',
  'login-form',
  'blocked',
  'no-cookie',
  'verify',
  'unsupported'
])

function readPendingFailures() {
  try {
    return Number(localStorage.getItem(PENDING_FAILURES_KEY)) || 0
  } catch (error) {
    return 0
  }
}

function writePendingFailures(value) {
  try {
    if (value <= 0) localStorage.removeItem(PENDING_FAILURES_KEY)
    else localStorage.setItem(PENDING_FAILURES_KEY, String(value))
  } catch (error) {
    // 存储不可用时按无计数处理，不影响本次恢复流程
  }
}

function readExpiredAt() {
  try {
    return Number(localStorage.getItem(EXPIRED_AT_KEY)) || 0
  } catch (error) {
    return 0
  }
}

function readExpiredReason() {
  try {
    return localStorage.getItem(EXPIRED_REASON_KEY) || null
  } catch (error) {
    return null
  }
}

function writeExpiredFlag(reason) {
  try {
    localStorage.setItem(EXPIRED_AT_KEY, String(Date.now()))
    if (reason) localStorage.setItem(EXPIRED_REASON_KEY, reason)
    else localStorage.removeItem(EXPIRED_REASON_KEY)
  } catch (error) {
    // 存储不可用时只是失去跨启动的只读缓存，不影响当前界面的横幅
  }
}

function clearExpiredFlag() {
  try {
    localStorage.removeItem(EXPIRED_AT_KEY)
    localStorage.removeItem(EXPIRED_REASON_KEY)
  } catch (error) {
    // 同上
  }
}

// 冷启动恢复会话最多等待 15 秒，避免弱网时首屏长时间停在启动页。
// 超时后请求仍可能成功：通过 onLateSuccess 把迟到的结果交给调用方补登，
// 否则用户明明持有可用会话，却会被一直留在登录页。
function restoreWithTimeout(api, onLateSuccess) {
  const version = sessionVersion()
  return new Promise((resolve, reject) => {
    // 超时后调用方已经按「网络故障」处理，此时迟到的 sessionExpired 必须另行上报，
    // 否则会被当成已处理的拒绝丢掉，用户会停在「看起来已登录、实际全部接口失效」的状态。
    let timedOut = false
    const timer = setTimeout(() => {
      timedOut = true
      const failure = apiError('恢复登录超时', { network: true })
      reject(failure)
    }, RESTORE_TIMEOUT_MS)
    api.restoreSession().then(
      (profile) => {
        clearTimeout(timer)
        if (timedOut) {
          if (typeof onLateSuccess === 'function') {
            try {
              const pending = onLateSuccess(profile)
              // 异步处理器失败同样不能变成未处理的 Promise 拒绝
              if (pending && typeof pending.catch === 'function') pending.catch(() => {})
            } catch (error) {
              // 迟到结果处理失败不能变成未处理的 Promise 拒绝
            }
          }
          return
        }
        resolve(profile)
      },
      (error) => {
        clearTimeout(timer)
        if (timedOut) {
          if (version === sessionVersion() && error?.sessionExpired) notifySessionExpired()
          return
        }
        reject(error)
      }
    )
  })
}

// 解密失败时延迟重读一次；仍读不出返回 null，由调用方保留原登录态
function retryPendingSession() {
  return new Promise((resolve) => {
    setTimeout(() => {
      loadAuthCookies().then(
        (state) => resolve(state?.restored ? state : null),
        () => resolve(null)
      )
    }, SESSION_PENDING_RETRY_MS)
  })
}

export const useAuthStore = defineStore('auth', () => {
  const user = ref(null)
  const loading = ref(false)
  const restoring = ref(false)
  // 本次会话是否刚完成登录：仅用于一次性欢迎提示，冷启动恢复会话不算
  const justLoggedIn = ref(false)
  // 恢复超时后迟到成功的标记：App 据此把停留在登录页的用户送回首页
  const lateRecoveredAt = ref(0)
  // 会话暂时不可用（网络/超时等可恢复原因）：保持登录态与已加载数据，等下一次重试
  const sessionSuspended = ref(false)
  // 登录票据已确认失效（学校统一认证到期）：保留课表快照与缓存做只读展示，
  // 只清凭据与敏感附件，等用户点横幅重新登录
  const sessionExpired = ref(false)
  const expiredReason = ref(null)
  // api 层据此判断「只读模式」：直接查询 store 状态，避免两份副本漂移
  setSessionBlockCheck(
    () => sessionExpired.value || loading.value || !!logoutPromise,
    () => user.value?.id
  )
  const isLoggedIn = computed(() => Boolean(user.value))
  let bootstrapPromise = null
  let expiringPromise = null
  let reloginPromise = null
  let silentCooldownUntil = 0
  // 主动退出后禁止任何自动重登，直到用户重新登录成功
  let manualLogout = false

  let logoutPromise = null
  const cleanupPending = 'jiaowu.session.cleanupPending'

  // 所有清理都尝试，任何一步明确失败都不能报告全部成功。
  async function clearAccountData() {
    const results = await Promise.allSettled([
      clearScheduleChange(),
      clearAuthDownloads(),
      clearPublicDownloads(),
      clearWidgetNow(),
      clearPersonalCaches(),
      clearCrashLog()
    ])
    return results.every((r) => r.status === 'fulfilled' && r.value !== false)
  }

  function invalidateAccount() {
    const version = invalidateSessionRequests()
    bootstrapPromise = null
    reloginPromise = null
    expiringPromise = null
    silentCooldownUntil = 0
    useAcademicStore().reset()
    useChangesStore().resetForAccount()
    resetAcademicApi()
    return version
  }

  // 标记仅包含布尔值；清理失败或进程中断后，下次启动必须先重试而不是恢复旧身份。
  function setCleanupPending(pending) {
    try {
      if (pending) localStorage.setItem(cleanupPending, '1')
      else localStorage.removeItem(cleanupPending)
    } catch {
      // 存储不可写时仍继续尝试删除原生数据。
    }
  }

  async function enforceReadOnlyExpiry() {
    const expiredAt = readExpiredAt()
    if (!expiredAt || Date.now() - expiredAt < READ_ONLY_TTL_MS) return false
    await logout()
    return true
  }
  function attemptSilentRelogin() {
    if (manualLogout) return Promise.resolve({ ok: false, reason: 'blocked' })
    if (reloginPromise) return reloginPromise
    if (Date.now() < silentCooldownUntil) {
      return Promise.resolve({ ok: false, reason: 'cooldown' })
    }
    const zf = new ZfAcademicApi()
    const version = sessionVersion()
    const pending = zf
      .reloginSilently({ timeoutMs: SILENT_RELOGIN_TIMEOUT_MS, expectedId: user.value?.id })
      .then((result) => {
        if (version !== sessionVersion()) return { ok: false, reason: 'blocked' }
        if (!result?.ok) {
          const reason = result?.reason || 'verify'
          const transient =
            reason === 'network' ||
            reason === 'timeout' ||
            reason === 'bridge' ||
            reason === 'canceled'
          silentCooldownUntil =
            Date.now() +
            (transient ? SILENT_RELOGIN_TRANSIENT_COOLDOWN_MS : SILENT_RELOGIN_COOLDOWN_MS)
          return { ok: false, reason }
        }
        // 静默过程中用户主动退出，迟到的成功结果必须丢弃
        if (manualLogout) return { ok: false, reason: 'blocked' }
        setAcademicApi(zf)
        user.value = result.profile
        sessionSuspended.value = false
        sessionExpired.value = false
        expiredReason.value = null
        clearExpiredFlag()
        writePendingFailures(0)
        silentCooldownUntil = 0
        return { ok: true, reason: 'ok' }
      })
      .catch(() => {
        if (version === sessionVersion())
          silentCooldownUntil = Date.now() + SILENT_RELOGIN_TRANSIENT_COOLDOWN_MS
        return { ok: false, reason: 'bridge' }
      })
      .finally(() => {
        if (reloginPromise === pending) reloginPromise = null
      })
    reloginPromise = pending
    return pending
  }

  // 会话暂时不可用但原因可能是网络/超时：只降级为「已挂起」，
  // 保留登录态、加密会话与已加载数据；下次回前台或用户点重试还能接上。
  function markSessionUnavailable() {
    sessionSuspended.value = true
  }

  // 票据确定不可续期（学校统一认证到期）：进入只读模式。
  // 只清凭据与敏感附件（附件里可能有别人材料），课表快照与个人缓存保留，
  // 用户仍能翻上次的课表/消息，再从横幅一键重新登录。
  async function markSessionExpired(reason) {
    if (manualLogout || sessionExpired.value) return
    const version = sessionVersion()
    sessionExpired.value = true
    expiredReason.value = reason || null
    sessionSuspended.value = false
    writeExpiredFlag(reason || null)
    try {
      await clearAuthCookies()
    } catch (error) {
      // 凭据清理失败不阻断只读展示，下次启动仍会再试
    }
    if (version !== sessionVersion()) return
    try {
      await Promise.all([clearAuthDownloads(), clearPublicDownloads()])
    } catch (error) {
      // 附件清理失败同样不影响只读模式
    }
    if (version !== sessionVersion()) return
    resetAcademicApi()
    writePendingFailures(0)
    if (user.value) return
    // 冷启动恢复失败时 user 还是空的：用快照资料撑起只读界面
    const zf = new ZfAcademicApi()
    const cached = zf.applySnapshot()
    if (!cached) return
    setAcademicApi(zf)
    user.value = cached
    try {
      useAcademicStore().applySnapshotSchedule(zf.snapshotSchedule())
    } catch (error) {
      // 快照课表应用失败时保持空态，不影响只读模式本身
    }
  }

  // 只有票据明确失效、用户主动退出或校方拒绝时才清空本机会话；
  // 网络、超时等暂时失败保留 Cookie 与快照，避免一次弱网就逼用户重新登录
  async function clearSessionOrKeepRetry(reason) {
    if (manualLogout) return
    if (DEFINITIVE_SILENT_FAILURES.has(reason)) {
      await markSessionExpired(reason)
      return
    }
    markSessionUnavailable()
  }

  // 会话失效统一出口：先静默续期，续不上再按失败原因决定是否清理本机数据
  async function expireSession() {
    if (expiringPromise) return expiringPromise
    const version = sessionVersion()
    const pending = (async () => {
      const result = await attemptSilentRelogin()
      if (version !== sessionVersion()) return false
      if (result.ok) return true
      await clearSessionOrKeepRetry(result.reason)
      return false
    })().finally(() => {
      if (expiringPromise === pending) expiringPromise = null
    })
    expiringPromise = pending
    return pending
  }

  setSessionExpiredHandler(expireSession)

  async function restoreSession() {
    // 个人数据缓存在加密存储里，读快照前必须先完成解密；失败也会 resolve，不影响后续判断
    const version = sessionVersion()
    await ensureSecureCache()
    try {
      if (version !== sessionVersion()) return false
      if (localStorage.getItem(cleanupPending)) {
        await logout()
        return false
      }
      if (await enforceReadOnlyExpiry()) return false
      if (version !== sessionVersion()) return false
      let state = await loadAuthCookies()
      if (version !== sessionVersion()) return false
      // 上次已确认票据失效：用快照续上只读界面（最多保留 7 天），
      // 而不是每次冷启动都直接甩回登录页
      const expiredAt = readExpiredAt()
      if (expiredAt) {
        const zf = new ZfAcademicApi()
        const cached = zf.applySnapshot()
        if (!cached) return false
        applyZfSession(zf, cached)
        sessionExpired.value = true
        expiredReason.value = readExpiredReason()
        useAcademicStore().applySnapshotSchedule(zf.snapshotSchedule())
        writePendingFailures(0)
        return true
      }
      if (state?.pending) {
        // 连续多次冷启动都读不出会话时不再沿用快照，交给用户重新登录
        const failures = readPendingFailures() + 1
        writePendingFailures(failures)
        if (failures > MAX_PENDING_FAILURES) return false
        // 本机存有会话但解密暂时失败：先用快照保持登录态，避免冷启动被踢回登录页
        const snapshotApi = new ZfAcademicApi()
        const cached = snapshotApi.applySnapshot(state.binding)
        if (cached) {
          applyZfSession(snapshotApi, cached)
          // 快照课表同步写入 academic store：首页首帧直接显示缓存，不再等网络
          useAcademicStore().applySnapshotSchedule(snapshotApi.snapshotSchedule())
          // 稍后补读一次会话，成功就静默补上实时数据；仍失败保持离线快照
          retryPendingSession().then((retried) => {
            if (!retried || version !== sessionVersion() || retried.binding !== state.binding)
              return
            writePendingFailures(0)
            refreshInBackground(snapshotApi)
          })
          return true
        }
        // 没有可用快照时再等一次，仍读不出才判定未登录（不清空本地会话）
        state = await retryPendingSession()
        if (!state || version !== sessionVersion()) return false
      }
      if (state && state.restored) {
        writePendingFailures(0)
        const zf = new ZfAcademicApi()
        const cached = zf.applySnapshot(state.binding)
        if (cached) {
          applyZfSession(zf, cached)
          // 快照课表同步写入 academic store：首页首帧直接显示缓存，不再等网络
          useAcademicStore().applySnapshotSchedule(zf.snapshotSchedule())
          // 先用快照渲染首屏，实时校验放到后台，避免启动被网络请求卡住
          refreshInBackground(zf)
          return true
        }
        const profile = await restoreWithTimeout(zf, (lateProfile) => {
          if (version === sessionVersion()) applyLateRestore(zf, lateProfile)
        })
        if (version !== sessionVersion()) return false
        applyZfSession(zf, profile)
        return true
      }
    } catch (error) {
      // 服务端明确判定失效时先静默换票；换不到再按原因决定是否清理。
      // 网络不可达或解析失败时保留本机数据，避免误登出。
      if (version === sessionVersion() && error?.sessionExpired) {
        const result = await attemptSilentRelogin()
        if (version !== sessionVersion()) return false
        if (result.ok) return true
        await clearSessionOrKeepRetry(result.reason)
      }
    }
    return false
  }

  function applyZfSession(zf, profile) {
    setAcademicApi(zf)
    user.value = profile
  }

  // 静默换票成功后把快照课表补成实时数据；刷新失败不影响「会话已恢复」这一事实
  async function refreshAfterRecovery() {
    const version = sessionVersion()
    try {
      const academic = useAcademicStore()
      await academic.initTerms()
      if (version !== sessionVersion()) return
      await academic.loadSchedule(academic.currentTerm, { force: true })
      if (version !== sessionVersion()) return
      // 断网期间降级成缓存的板块一并补成实时数据，避免会话恢复后仍停在「网络不可用」
      const stale = []
      if (academic.portalNoticesOffline) stale.push(academic.loadPortalNotices({ force: true }))
      if (academic.messagesOffline) stale.push(academic.loadMessages('unread', { force: true }))
      if (stale.length) await Promise.all(stale)
    } catch (error) {
      // 刷新失败时保留快照，下次进入页面仍会重试
    }
  }

  // 后台静默校验：成功则刷新页面数据，会话失效则清理并退回登录页
  function refreshInBackground(zf) {
    const version = sessionVersion()
    restoreWithTimeout(zf)
      .then(async () => {
        if (version !== sessionVersion()) return
        const academic = useAcademicStore()
        // 保留快照课表，只把实时数据替换进来；不再 reset，避免首页清空后闪回加载态
        await academic.initTerms()
        if (version !== sessionVersion()) return
        await academic.loadSchedule(academic.currentTerm, { force: true })
      })
      .catch(async (error) => {
        if (version !== sessionVersion() || !error?.sessionExpired) return
        const recovered = await expireSession()
        if (!recovered) return
        // 静默换票成功：把快照课表补成实时数据，页面无需跳到登录页
        await refreshAfterRecovery()
      })
  }

  // 恢复超时后请求仍可能成功：把迟到的会话补进来，避免用户停在登录页。
  // 只有当前没有登录态且不是主动退出时才应用，防止覆盖新登录或退出后的状态。
  async function applyLateRestore(zf, profile) {
    if (manualLogout || user.value) return
    applyZfSession(zf, profile)
    // 与静默换票成功分支保持一致：迟到成功也要清掉挂起 / 失效标记
    sessionSuspended.value = false
    sessionExpired.value = false
    expiredReason.value = null
    clearExpiredFlag()
    writePendingFailures(0)
    silentCooldownUntil = 0
    lateRecoveredAt.value = Date.now()
    // 回前台重试可能正在恢复：不要在途时清空 Promise，避免并发启动第三次恢复
    if (!restoring.value) bootstrapPromise = null
    try {
      useAcademicStore().applySnapshotSchedule(zf.snapshotSchedule())
    } catch (error) {
      // 快照应用失败不影响登录态，后续刷新会补上
    }
    refreshAfterRecovery()
  }

  // 冷启动恢复失败后由回前台触发：清掉缓存的结果再走一次，避免永久停在失败态。
  async function retryBootstrap() {
    if (manualLogout || user.value || restoring.value || loading.value || logoutPromise)
      return false
    bootstrapPromise = null
    return bootstrap()
  }

  // 静默登录 Activity 结束本身就会触发回前台。只有用户点重试才跳过冷却。
  async function retrySession({ automatic = false } = {}) {
    if (!user.value || manualLogout || loading.value || sessionExpired.value) return false
    if (automatic && (!sessionSuspended.value || reloginPromise)) return false
    if (!automatic) silentCooldownUntil = 0
    const result = await attemptSilentRelogin()
    if (!result.ok) return false
    await refreshAfterRecovery()
    return true
  }

  // 原生后台换票成功（回前台补保活）：会话已恢复，清掉只读标记并把缓存板块补成实时数据
  async function markSessionRecovered() {
    if (!user.value) return false
    sessionExpired.value = false
    sessionSuspended.value = false
    clearExpiredFlag()
    await refreshAfterRecovery()
    return true
  }

  // 启动时后台恢复会话，页面先挂载，路由守卫等待该结果后再决定去向
  function bootstrap() {
    if (!bootstrapPromise) {
      restoring.value = true
      bootstrapPromise = restoreSession()
        .catch(() => false)
        .finally(() => {
          restoring.value = false
        })
    }
    return bootstrapPromise
  }

  async function loginWithSso() {
    if (loading.value || logoutPromise) throw new Error('正在处理登录状态，请稍后重试')
    loading.value = true
    const version = invalidateSessionRequests()
    reloginPromise = null
    expiringPromise = null
    bootstrapPromise = null
    try {
      // 不允许旧教务会话和新 CAS 票据混用。认证失败仅保留原账号只读数据。
      if (user.value && !sessionExpired.value) {
        sessionExpired.value = true
        expiredReason.value = 'reauth'
        writeExpiredFlag('reauth')
      }
      await clearAuthCookies()
      assertSessionVersion(version)
      const zf = new ZfAcademicApi()
      const profile = await zf.loginWithSso(async (verified) => {
        assertSessionVersion(version)
        // 同一身份可保留历史及提醒偏好。无身份、跨账号都按不可信旧数据处理。
        const same = user.value?.id && user.value.id === verified.id
        useAcademicStore().reset()
        if (!same) {
          useChangesStore().resetForAccount()
          user.value = null
          setCleanupPending(true)
          const clean = await clearAccountData()
          assertSessionVersion(version)
          if (!clean) throw new Error('上个账号的数据未能完全清除，请重试')
          setCleanupPending(false)
        }
      })
      assertSessionVersion(version)
      applyZfSession(zf, profile)
      justLoggedIn.value = true
      sessionSuspended.value = false
      sessionExpired.value = false
      expiredReason.value = null
      clearExpiredFlag()
      writePendingFailures(0)
      manualLogout = false
      silentCooldownUntil = 0
      return profile
    } catch (error) {
      if (error?.sessionExpired) throw new Error('登录未生效，请重试')
      throw error
    } finally {
      loading.value = false
    }
  }

  function logout() {
    if (logoutPromise) return logoutPromise
    manualLogout = true
    setCleanupPending(true)
    invalidateAccount()
    user.value = null
    justLoggedIn.value = false
    sessionSuspended.value = false
    sessionExpired.value = false
    expiredReason.value = null
    writePendingFailures(0)
    logoutPromise = (async () => {
      const results = await Promise.allSettled([
        setKeepAlive(false),
        clearSsoSession(),
        clearAuthCookies(),
        clearAccountData()
      ])
      const ok = results.every((r) => r.status === 'fulfilled' && r.value !== false)
      if (ok) {
        clearExpiredFlag()
        setCleanupPending(false)
      }
      return ok
    })().finally(() => {
      logoutPromise = null
    })
    return logoutPromise
  }

  function consumeJustLoggedIn() {
    if (!justLoggedIn.value) return false
    justLoggedIn.value = false
    return true
  }

  return {
    user,
    loading,
    restoring,
    isLoggedIn,
    sessionSuspended,
    sessionExpired,
    expiredReason,
    lateRecoveredAt,
    bootstrap,
    retryBootstrap,
    loginWithSso,
    logout,
    retrySession,
    markSessionRecovered,
    enforceReadOnlyExpiry,
    consumeJustLoggedIn
  }
})
