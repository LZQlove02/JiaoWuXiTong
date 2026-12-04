// 动效分级：启动时识别设备能力，把结果写到 <html data-motion="...">。
// full = 完整动效，lite = 精简，off = 仅保留必要的颜色变化。
const REDUCED_MOTION_QUERY = '(prefers-reduced-motion: reduce)'

export function resolveMotionTier({ reduced = false, cores = 0, memory = 0 } = {}) {
  if (reduced) return 'off'
  if (cores > 0 && cores <= 2) return 'lite'
  if (memory > 0 && memory < 2) return 'lite'
  if (cores >= 4 && (memory === 0 || memory >= 4)) return 'full'
  return 'lite'
}

export function applyMotionTier() {
  if (typeof document === 'undefined') return 'full'
  const media =
    typeof window !== 'undefined' && typeof window.matchMedia === 'function'
      ? window.matchMedia(REDUCED_MOTION_QUERY)
      : null
  const nav = typeof navigator !== 'undefined' ? navigator : {}
  const cores = Number(nav.hardwareConcurrency) || 0
  const memory = Number(nav.deviceMemory) || 0
  const tier = resolveMotionTier({ reduced: Boolean(media?.matches), cores, memory })
  document.documentElement.dataset.motion = tier
  // 系统「减弱动效」在运行中切换时同步降级，不需要重启应用
  if (media?.addEventListener) {
    media.addEventListener('change', (event) => {
      document.documentElement.dataset.motion = resolveMotionTier({
        reduced: event.matches,
        cores,
        memory
      })
    })
  }
  return tier
}
