import { computed, onUnmounted, reactive } from 'vue'
import { withTimeout } from '../utils/timeout'

const PULL_THRESHOLD = 56
const PULL_MAX = 88
const PULL_HOLD = 56
const PULL_SLOP = 6
// 刷新兜底时长：接口再慢也要给用户一个结论，不能一直转圈
const REFRESH_TIMEOUT_MS = 12000

const pullLabels = {
  pulling: '下拉刷新',
  ready: '松开刷新',
  refreshing: '正在刷新…',
  done: '刷新完成',
  offline: '网络不可用，显示缓存',
  failed: '刷新失败',
  expired: '登录已过期，请重新登录'
}

// 刷新结果到提示状态的映射：只有已知的异常态才保留，其余都算成功。
// 独立导出便于单测，避免为一句文案去挂载组件。
export function refreshResultState(result) {
  if (result === 'offline' || result === 'failed' || result === 'expired') return result
  return 'done'
}

export function usePullRefresh({ onRefresh, atPageTop, isDragActive = () => false }) {
  const pull = reactive({ state: 'idle', distance: 0 })
  const pullLabel = computed(() => pullLabels[pull.state] || '下拉刷新')
  const indicatorStyle = computed(() => ({
    transform: `translate(-50%, ${pull.distance - 44}px)`,
    opacity: pull.state === 'idle' ? 0 : 1
  }))
  const iconStyle = computed(() => {
    if (pull.state === 'refreshing' || pull.distance === 0) return {}
    return { transform: `rotate(${Math.min(180, pull.distance * 2.4)}deg)` }
  })

  let startY = 0
  let tracking = false
  let doneTimer = null
  let unmounted = false

  function reset() {
    pull.state = 'idle'
    pull.distance = 0
  }

  function onPullStart(event) {
    if (event.touches.length !== 1) {
      tracking = false
      return
    }
    if (isDragActive() || pull.state === 'refreshing' || !atPageTop()) {
      tracking = false
      return
    }
    tracking = true
    startY = event.touches[0].clientY
    if (doneTimer) {
      clearTimeout(doneTimer)
      doneTimer = null
    }
    if (pull.state !== 'idle') reset()
  }

  function onPullMove(event) {
    if (!tracking) return
    if (event.touches.length !== 1 || isDragActive()) {
      tracking = false
      reset()
      return
    }
    const dy = event.touches[0].clientY - startY
    if (dy <= 0) {
      tracking = false
      reset()
      return
    }
    if (dy < PULL_SLOP) return
    if (event.cancelable) event.preventDefault()
    pull.distance = Math.min(PULL_MAX, (dy - PULL_SLOP) * 0.55)
    pull.state = pull.distance >= PULL_THRESHOLD ? 'ready' : 'pulling'
  }

  function onPullEnd() {
    if (!tracking) return
    tracking = false
    if (pull.state === 'ready') {
      triggerRefresh()
      return
    }
    reset()
  }

  function onPullCancel() {
    tracking = false
    reset()
  }

  async function triggerRefresh() {
    if (pull.state === 'refreshing') return
    pull.state = 'refreshing'
    pull.distance = PULL_HOLD
    let result = 'failed'
    try {
      result = await withTimeout(onRefresh(), REFRESH_TIMEOUT_MS, 'failed')
    } catch (error) {
      result = 'failed'
    } finally {
      pull.state = refreshResultState(result)
      // 请求可能在页面卸载后才结束，卸载后不再创建定时器
      if (!unmounted) doneTimer = setTimeout(reset, 1400)
    }
  }

  onUnmounted(() => {
    unmounted = true
    if (doneTimer) clearTimeout(doneTimer)
  })

  return {
    pull,
    pullLabel,
    indicatorStyle,
    iconStyle,
    onPullStart,
    onPullMove,
    onPullEnd,
    onPullCancel
  }
}
