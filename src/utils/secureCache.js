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
// 解密期间和就绪后的变更共用一条队列，避免旧写入在清理完成后重新落盘。
const pending = []
let draining = false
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
    // hydrate 最后一次 await 与 finally 之间仍可能有变更入队。
    flushPending()
  })
  return hydrating
}

async function hydrate() {
  if (!isNative()) return
  try {
    const result = await SecureCache.loadAll()
    const entries = result?.entries || {}
    for (const key of Object.keys(entries)) {
      // 解密期间的写入、删除、按前缀清理均优先于磁盘旧值。
      if (hasPendingChange(key)) continue
      mirror.set(key, String(entries[key]))
    }
  } catch (error) {
    // 原生读取失败：按空缓存处理，后续写入仍会尝试加密落盘
  }
  await migrateLegacy()
  await flushPending()
}

function hasPendingChange(key) {
  return pending.some((op) => (op.prefix != null ? key.startsWith(op.prefix) : op.key === key))
}

function enqueue(op) {
  return new Promise((resolve) => {
    pending.push({ ...op, resolve })
    if (hydrated) flushPending()
    else ensureSecureCache()
  })
}

/** 单条失败不阻断后续清理；调用方可以等到该次操作的原生结果。 */
async function flushPending() {
  if (draining) return
  draining = true
  while (pending.length) {
    const op = pending.shift()
    try {
      await op.run()
      op.resolve(true)
    } catch (error) {
      op.resolve(false)
    }
  }
  draining = false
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
    if (!raw || hasPendingChange(key)) continue
    let saved = mirror.has(key)
    if (!saved) {
      try {
        await SecureCache.put({ key, value: raw })
        if (!hasPendingChange(key)) mirror.set(key, raw)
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
  return enqueue({ key, run: () => SecureCache.put({ key, value }) })
}

export async function removeSecure(key) {
  mirror.delete(key)
  let localOk = true
  try {
    localStorage.removeItem(key)
  } catch (error) {
    localOk = false
  }
  if (!isNative()) return localOk
  const removed = await enqueue({ key, run: () => SecureCache.remove({ key }) })
  return removed && localOk
}

/** 同时处理 Web 预览和 Android 尚未迁移成功的旧版明文。 */
export function clearLocalPrefixes(prefixes) {
  let ok = true
  try {
    for (let i = localStorage.length - 1; i >= 0; i -= 1) {
      try {
        const key = localStorage.key(i)
        if (key && prefixes.some((prefix) => key.startsWith(prefix))) localStorage.removeItem(key)
      } catch (error) {
        ok = false
      }
    }
  } catch (error) {
    return false
  }
  return ok
}

/** 立即使镜像失效；所有前缀都确认删除后才返回 true。 */
export async function clearSecure(prefixes = SECURE_PREFIXES) {
  for (const key of mirror.keys()) {
    if (prefixes.some((prefix) => key.startsWith(prefix))) mirror.delete(key)
  }
  const localOk = clearLocalPrefixes(prefixes)
  if (!isNative()) return localOk
  const results = await Promise.all(
    prefixes.map((prefix) => enqueue({ prefix, run: () => SecureCache.clear({ prefix }) }))
  )
  return localOk && results.every(Boolean)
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
