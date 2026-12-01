// 记录最近一次路由跳转是否由浏览器返回/前进（popstate）触发。
// 页面用它区分「从详情返回」与「从 Tab 进入」，避免依赖 vue-router 内部 history.state。
let popped = false
let last = { fromName: null, toName: null, viaPop: false }

if (typeof window !== 'undefined') {
  window.addEventListener('popstate', () => {
    popped = true
  })
}

/** 由路由 afterEach 调用；失败/取消的导航也会清掉 pop 标记，避免泄漏到下一次跳转。 */
export function recordNavigation(to, from, failed) {
  const viaPop = popped
  popped = false
  if (failed) return
  last = {
    fromName: from?.name ?? null,
    toName: to?.name ?? null,
    viaPop
  }
}

/** 最近一次成功导航的来源、去向与是否由返回触发。 */
export function lastNavigation() {
  return last
}
