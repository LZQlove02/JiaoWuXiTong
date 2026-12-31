// 本地数据保留期限：个人缓存最长 30 天，公开内容缓存最长 7 天。
// 启动时清理超期条目，避免退出登录前长期堆积历史数据。
// 个人数据在 App 内走 secureCache（加密存储），这里同时处理加密层与旧版 localStorage 明文。
import {
  clearLocalPrefixes,
  clearSecure,
  isSecureCacheReady,
  readSecure,
  removeSecure,
  secureKeys
} from './secureCache'

export const PERSONAL_RETENTION_MS = 30 * 24 * 60 * 60 * 1000
export const PUBLIC_RETENTION_MS = 7 * 24 * 60 * 60 * 1000

const PERSONAL_PREFIXES = ['jiaowu.data.v1.', 'jiaowu.portal.v1.']
const PUBLIC_PREFIX = 'jiaowu.cache.public.v1.'
const SNAPSHOT_KEY = 'jiaowu.zf.snapshot.v1'

// 设置页仅清业务缓存，保留恢复登录及离线课表所需的快照。退出、换号和到期均不保留。
export function clearPersonalCaches({ keepSnapshot = false } = {}) {
  return clearSecure(keepSnapshot ? PERSONAL_PREFIXES : undefined)
}

export function clearPublicCaches() {
  return clearLocalPrefixes([PUBLIC_PREFIX])
}

function isExpired(value, limit, now) {
  const time = typeof value === 'number' ? value : Date.parse(value)
  if (!Number.isFinite(time)) return true
  return now - time > limit
}

// 加密存储层：按镜像键名遍历，超期或损坏即删除。
// 镜像未就绪（App 冷启动、原生解密还没回来）时必须整体跳过，否则会把「读不到」当成损坏全部清掉。
function pruneSecure(now) {
  if (!isSecureCacheReady()) return 0
  let removed = 0
  for (const key of secureKeys([SNAPSHOT_KEY, ...PERSONAL_PREFIXES])) {
    let entry = null
    try {
      entry = JSON.parse(readSecure(key) || '')
    } catch (error) {
      removeSecure(key)
      removed += 1
      continue
    }
    // 快照按抓取时间，其余按缓存时间；两者保留期相同
    const stamp = key === SNAPSHOT_KEY ? entry?.fetchedAt : entry?.cachedAt
    if (isExpired(stamp, PERSONAL_RETENTION_MS, now)) {
      removeSecure(key)
      removed += 1
    }
  }
  return removed
}

export function pruneLocalData(storage = globalThis.localStorage, now = Date.now()) {
  let removed = pruneSecure(now)
  if (!storage) return removed
  try {
    const keys = Object.keys(storage)
    for (const key of keys) {
      if (key === SNAPSHOT_KEY) {
        try {
          const snapshot = JSON.parse(storage.getItem(key) || '')
          if (isExpired(snapshot?.fetchedAt, PERSONAL_RETENTION_MS, now)) {
            storage.removeItem(key)
            removed += 1
          }
        } catch (error) {
          storage.removeItem(key)
          removed += 1
        }
        continue
      }
      if (PERSONAL_PREFIXES.some((prefix) => key.startsWith(prefix))) {
        try {
          const entry = JSON.parse(storage.getItem(key) || '')
          if (isExpired(entry?.cachedAt, PERSONAL_RETENTION_MS, now)) {
            storage.removeItem(key)
            removed += 1
          }
        } catch (error) {
          storage.removeItem(key)
          removed += 1
        }
        continue
      }
      if (key.startsWith(PUBLIC_PREFIX)) {
        try {
          const entry = JSON.parse(storage.getItem(key) || '')
          if (isExpired(entry?.cachedAt, PUBLIC_RETENTION_MS, now)) {
            storage.removeItem(key)
            removed += 1
          }
        } catch (error) {
          storage.removeItem(key)
          removed += 1
        }
      }
    }
  } catch (error) {
    // 存储不可用时跳过清理
  }
  return removed
}
