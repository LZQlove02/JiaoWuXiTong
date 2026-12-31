import { watch } from 'vue'

/**
 * 只接受站内绝对路径。查询参数重复出现时 Vue Router 给的是数组，
 * 直接交给 router.replace 会抛错并被当成「登录失败」；协议相对地址则可能离开应用。
 */
export function safeRedirect(value, router) {
  if (typeof value !== 'string') return '/'
  if (!value.startsWith('/')) return '/'
  if (value.startsWith('//') || value.startsWith('/\\')) return '/'
  // 登录页不能回跳自身；只允许路由表中已注册的页面。
  if (/^\/login(?:[/?#]|$)/i.test(value)) return '/'
  if (router && !router.resolve(value).matched.length) return '/'
  return value
}

// 登录成功、重新认证和后台恢复共用这一处跳转。取消登录不改动 redirect。
export function watchLoginRedirect(router, auth) {
  return watch(
    [
      () => auth.isLoggedIn,
      () => auth.sessionExpired || auth.sessionSuspended,
      () => router.currentRoute.value.name
    ],
    ([loggedIn, blocked, name], [wasLoggedIn]) => {
      // 已登录用户主动重新认证时保留登录页，直到只读/挂起状态清除。
      if (!loggedIn || name !== 'login' || (wasLoggedIn && blocked)) return
      router.replace(safeRedirect(router.currentRoute.value.query.redirect, router))
    }
  )
}
