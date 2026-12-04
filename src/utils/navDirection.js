import { ref } from 'vue'

// 记录最近一次路由跳转是否由浏览器返回/前进（popstate）触发。
// 页面用它区分「从详情返回」与「从 Tab 进入」，避免依赖 vue-router 内部 history.state。
let popped = false
let last = { fromName: null, toName: null, viaPop: false }
// 路由转场名称：由 afterEach 在 DOM 更新前写入，App.vue 直接绑定到 transition
export const navTransition = ref('tab')

if (typeof window !== 'undefined') {
  window.addEventListener('popstate', () => {
    popped = true
  })
}

function resolveTransition(to, from) {
  if (!from) return 'page-fade'
  if (last.viaPop) return 'page-back'
  if (to?.meta?.tab === true) return 'tab'
  if (to?.name === 'login' || from?.name === 'login') return 'page-fade'
  return 'page-forward'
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
  navTransition.value = resolveTransition(to, from)
}

/** 最近一次成功导航的来源、去向与是否由返回触发。 */
export function lastNavigation() {
  return last
}
