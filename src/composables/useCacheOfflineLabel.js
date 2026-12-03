import { computed } from 'vue'
import { useAuthStore } from '../stores/auth'

/** 板块降级成缓存时的原因文案：会话到期与断网给用户的下一步不同。 */
export function cacheOfflineLabel(sessionExpired) {
  return sessionExpired ? '登录已过期，显示缓存' : '网络不可用，显示缓存'
}

/**
 * 各页面的「显示缓存」横幅共用。接口被会话守卫拒绝时板块同样会标记为离线，
 * 但此时提示「网络不可用」与真实原因不符，用户会去检查网络而不是重新登录。
 */
export function useCacheOfflineLabel() {
  const auth = useAuthStore()
  return computed(() => cacheOfflineLabel(auth.sessionExpired))
}
