import { clearSecure, readSecure, writeSecure } from './secureCache'
import { sessionOwner } from './sessionState'

const PREFIX = 'jiaowu.portal.v1.'

export const PORTAL_NOTICE_TTL = 6 * 60 * 60 * 1000
export const PORTAL_NOTICE_DETAIL_TTL = 7 * 24 * 60 * 60 * 1000

export function readPortalCache(key, ttlMs) {
  try {
    const raw = readSecure(PREFIX + key)
    if (!raw) return null
    const entry = JSON.parse(raw)
    if (!entry || typeof entry !== 'object' || !entry.data || !entry.cachedAt) {
      return null
    }
    // 相同通知编号可能属于不同账号。旧版没有归属的缓存不再用于登录后的展示。
    if (entry.owner !== sessionOwner()) return null
    const cachedTime = Date.parse(entry.cachedAt)
    if (!Number.isFinite(cachedTime)) return null
    return {
      data: entry.data,
      cachedAt: entry.cachedAt,
      expired: Date.now() - cachedTime > ttlMs
    }
  } catch (error) {
    return null
  }
}

export function writePortalCache(key, data) {
  const cachedAt = new Date().toISOString()
  try {
    writeSecure(PREFIX + key, JSON.stringify({ owner: sessionOwner(), data, cachedAt }))
  } catch (error) {
    // 本地存储不可用时只影响离线回退
  }
  // 返回写入时间：调用方在没有 fetchedAt 时用它做「缓存于」展示
  return cachedAt
}

// 退出登录、会话失效或清除本机数据时调用，避免下一个账号读到上一个人的通知与消息
export function clearPortalCache() {
  return clearSecure([PREFIX])
}
