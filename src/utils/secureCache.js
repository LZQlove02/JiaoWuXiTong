// 个人数据的加密存储层。
//
// 背景：课表快照、成绩/消息/通知缓存里有姓名、班级、专业、成绩、评教记录，
// 之前直接明文写 localStorage，root 设备或调试包可直读。原生侧新增 SecureCache 插件，
// 用 Android Keystore 的 AES-GCM 密钥（与桌面组件、变更基线同一把）加密后落盘。
//
// 两种运行环境的语义刻意保持一致：
// - App 内：内存镜像同步读 + 异步落盘。启动时一次性解密全量，之后读写与 localStorage 一样是同步的，
//   调用方（zf.js 快照、dataCache、portalCache）不需要改成异步，避免大范围回归。
// - Web 预览：没有原生加密能力，继续直读直写 localStorage（预览不承载真实个人数据）。
import { Capacitor, registerPlugin } from '@capacitor/core'

const SecureCache = registerPlugin('SecureCache')

// 迁移与清理只针对这三类个人数据；主题、免责声明等偏好仍留在 localStorage
export const SECURE_PREFIXES = ['jiaowu.zf.snapshot.v1', 'jiaowu.data.v1.', 'jiaowu.portal.v1.']

const mirror = new Map()
// 镜像尚未解密完成时发生的写入/删除：先记录，hydrate 结束后按顺序补齐，
// 否则这些改动只停在内存里，下一次启动会被磁盘旧值覆盖。
const pending = []
let hydrated = false
let hydrating = null

function isNative() {
  return Capacitor.isNativePlatform()
}

export function isSecureKey(key) {
  return SECURE_PREFIXES.some((prefix) => key === prefix || key.startsWith(prefix))
}

/** 镜像是否已完成首次解密；未完成时同步读一律返回 null，清理逻辑必须跳过以免误删。 */
export function isSecureCacheReady() {
  return hydrated
}

/**
 * 启动时一次性把本机缓存解密到内存，并把旧版本留在 localStorage 的明文迁移过来。
 * 幂等、永不 reject：失败时按「无离线缓存」继续，不影响登录。
 */
export function ensureSecureCache() {
  if (hydrated) return Promise.resolve()
  if (hydrating) return hydrating
  hydrating = hydrate().finally(() => {
    hydrated = true
    hydrating = null
  })
  return hydrating
}

async function hydrate() {
  if (!isNative()) return
  try {
    const result = await SecureCache.loadAll()
    const entries = result?.entries || {}
    for (const key of Object.keys(entries)) {
      // 解密期间已经产生新写入的键不能被磁盘旧值覆盖，否则会丢掉刚写的内容
      if (pending.some((op) => op.type === 'put' && op.key === key)) continue
      mirror.set(key, String(entries[key]))
    }
  } catch (error) {
    // 原生读取失败：按空缓存处理，后续写入仍会尝试加密落盘
  }
  await migrateLegacy()
  await flushPending()
}

/** 补齐 hydrate 期间发生的写入/删除，保持与内存镜像一致的最终状态。 */
async function flushPending() {
  while (pending.length) {
    const op = pending.shift()
    try {
      if (op.type === 'put') await SecureCache.put({ key: op.key, value: op.value })
      else await SecureCache.remove({ key: op.key })
    } catch (error) {
      // 单条补齐失败不影响其余操作；该条只是缺少离线缓存
    }
  }
}

/** 旧版本明文缓存迁移：只有成功写入加密存储后才删除原明文。 */
async function migrateLegacy() {
  const legacy = []
  try {
    for (let index = 0; index < localStorage.length; index += 1) {
      const key = localStorage.key(index)
      if (key && isSecureKey(key)) legacy.push(key)
    }
  } catch (error) {
    return
  }
  for (const key of legacy) {
    let raw = null
    try {
      raw = localStorage.getItem(key)
    } catch (error) {
      continue
    }
    if (!raw) continue
    const merged = mirror.has(key) ? mirror.get(key) : raw
    let saved = mirror.has(key)
    if (!saved) {
      try {
        await SecureCache.put({ key, value: raw })
        mirror.set(key, raw)
        saved = true
      } catch (error) {
        // 加密失败（Keystore 不可用）时保留明文，下次启动重试，不丢用户缓存
        saved = false
      }
    }
    if (!saved) continue
    try {
      localStorage.removeItem(key)
    } catch (error) {
      // 明文没删掉也不影响功能，下次启动会再走一遍迁移
    }
    if (merged && !mirror.has(key)) mirror.set(key, merged)
  }
}

/** 同步读取；镜像未就绪或键不存在返回 null。 */
export function readSecure(key) {
  if (!isNative()) {
    try {
      return localStorage.getItem(key)
    } catch (error) {
      return null
    }
  }
  if (!mirror.has(key)) return null
  return mirror.get(key)
}

/** 同步更新镜像并异步落盘；失败只影响离线回退，不打断当前流程。 */
export function writeSecure(key, value) {
  if (typeof value !== 'string') return
  if (!isNative()) {
    try {
      localStorage.setItem(key, value)
    } catch (error) {
      // 存储空间不足时放弃缓存
    }
    return
  }
  mirror.set(key, value)
  if (!hydrated) {
    pending.push({ type: 'put', key, value })
    return
  }
  SecureCache.put({ key, value }).catch(() => {
    // 加密或写入失败：镜像仍有效，仅本次离线缓存缺失
  })
}

export function removeSecure(key) {
  if (!isNative()) {
    try {
      localStorage.removeItem(key)
    } catch (error) {
      // 存储不可用时无需处理
    }
    return
  }
  mirror.delete(key)
  if (!hydrated) {
    pending.push({ type: 'remove', key })
    return
  }
  SecureCache.remove({ key }).catch(() => {})
}

/** 按前缀清理个人缓存；退出登录、会话失效时调用。 */
export function clearSecure(prefixes = SECURE_PREFIXES) {
  for (const key of [...mirror.keys()]) {
    if (prefixes.some((prefix) => key === prefix || key.startsWith(prefix))) mirror.delete(key)
  }
  if (!isNative()) {
    try {
      Object.keys(localStorage)
        .filter((key) => prefixes.some((prefix) => key === prefix || key.startsWith(prefix)))
        .forEach((key) => localStorage.removeItem(key))
    } catch (error) {
      // 存储不可用时无需处理
    }
    return
  }
  if (!hydrated) return
  prefixes.forEach((prefix) => {
    SecureCache.clear({ prefix }).catch(() => {})
  })
}

/** 当前镜像里的键名，供保留期清理遍历（避免逐条解密）。 */
export function secureKeys(prefixes = SECURE_PREFIXES) {
  if (!isNative()) {
    try {
      return Object.keys(localStorage).filter((key) =>
        prefixes.some((prefix) => key === prefix || key.startsWith(prefix))
      )
    } catch (error) {
      return []
    }
  }
  return [...mirror.keys()].filter((key) =>
    prefixes.some((prefix) => key === prefix || key.startsWith(prefix))
  )
}

/** 估算镜像占用（UTF-16 每字符 2 字节），用于「存储占用」展示。 */
export function estimateSecureBytes() {
  let total = 0
  for (const [key, value] of mirror.entries()) {
    total += (key.length + String(value).length) * 2
  }
  return total
}

/** 仅供测试与诊断：清空内存镜像，不改动磁盘。 */
export function resetSecureMirror() {
  mirror.clear()
  pending.length = 0
  hydrated = false
  hydrating = null
}
