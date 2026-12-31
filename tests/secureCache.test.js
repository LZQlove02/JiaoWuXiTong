import { beforeEach, describe, expect, it, vi } from 'vitest'

// 原生分支：验证「解密到镜像 + 旧明文迁移 + 写穿到插件」这套语义。
// 非原生分支由其它缓存测试覆盖（它们直接用 localStorage）。
const native = vi.hoisted(() => ({
  loadAll: vi.fn(async () => ({ entries: {} })),
  put: vi.fn(async () => {}),
  remove: vi.fn(async () => {}),
  clear: vi.fn(async () => {}),
  keys: vi.fn(async () => ({ keys: [] }))
}))

vi.mock('@capacitor/core', () => ({
  Capacitor: { isNativePlatform: () => true },
  registerPlugin: () => native
}))

const {
  SECURE_PREFIXES,
  clearSecure,
  ensureSecureCache,
  isSecureKey,
  readSecure,
  removeSecure,
  resetSecureMirror,
  secureKeys,
  writeSecure
} = await import('../src/utils/secureCache')

describe('加密存储层（原生分支）', () => {
  beforeEach(() => {
    localStorage.clear()
    resetSecureMirror()
    native.loadAll.mockReset()
    native.loadAll.mockResolvedValue({ entries: {} })
    native.put.mockReset()
    native.put.mockResolvedValue(undefined)
    native.remove.mockReset()
    native.remove.mockResolvedValue(undefined)
    native.clear.mockReset()
    native.clear.mockResolvedValue(undefined)
  })

  it('启动时把本机解密结果放进镜像，重复调用只读一次', async () => {
    native.loadAll.mockResolvedValue({
      entries: { 'jiaowu.data.v1.grades': '{"data":{},"cachedAt":"2026-11-01T00:00:00.000Z"}' }
    })
    await ensureSecureCache()
    await ensureSecureCache()
    expect(native.loadAll).toHaveBeenCalledTimes(1)
    expect(readSecure('jiaowu.data.v1.grades')).toContain('"data"')
  })

  it('旧版明文缓存迁移成功后才删除 localStorage 原文', async () => {
    localStorage.setItem('jiaowu.zf.snapshot.v1', '{"profile":{}}')
    await ensureSecureCache()
    expect(native.put).toHaveBeenCalledWith({
      key: 'jiaowu.zf.snapshot.v1',
      value: '{"profile":{}}'
    })
    expect(localStorage.getItem('jiaowu.zf.snapshot.v1')).toBeNull()
    expect(readSecure('jiaowu.zf.snapshot.v1')).toBe('{"profile":{}}')
  })

  it('加密失败时保留明文，留给下次启动重试', async () => {
    native.put.mockRejectedValue(new Error('keystore unavailable'))
    localStorage.setItem('jiaowu.data.v1.grades', '{"data":{}}')
    await ensureSecureCache()
    expect(localStorage.getItem('jiaowu.data.v1.grades')).toBe('{"data":{}}')
    expect(readSecure('jiaowu.data.v1.grades')).toBeNull()
  })

  it('写入走镜像同步读 + 插件异步落盘', async () => {
    await ensureSecureCache()
    writeSecure('jiaowu.portal.v1.notices.index', '{"data":{}}')
    expect(readSecure('jiaowu.portal.v1.notices.index')).toBe('{"data":{}}')
    expect(native.put).toHaveBeenCalledWith({
      key: 'jiaowu.portal.v1.notices.index',
      value: '{"data":{}}'
    })
  })

  it('清理按前缀同时清镜像与磁盘', async () => {
    await ensureSecureCache()
    writeSecure('jiaowu.data.v1.grades', 'a')
    writeSecure('jiaowu.data.v1.messages', 'b')
    writeSecure('jiaowu.portal.v1.notices.index', 'c')
    const cleared = clearSecure(['jiaowu.data.v1.'])
    expect(readSecure('jiaowu.data.v1.grades')).toBeNull()
    expect(readSecure('jiaowu.portal.v1.notices.index')).toBe('c')
    expect(await cleared).toBe(true)
    expect(native.clear).toHaveBeenCalledWith({ prefix: 'jiaowu.data.v1.' })
  })

  it('单条删除同时清镜像与磁盘', async () => {
    await ensureSecureCache()
    localStorage.setItem('jiaowu.zf.snapshot.v1', 'legacy')
    writeSecure('jiaowu.zf.snapshot.v1', 'x')
    const removed = removeSecure('jiaowu.zf.snapshot.v1')
    expect(readSecure('jiaowu.zf.snapshot.v1')).toBeNull()
    expect(await removed).toBe(true)
    expect(localStorage.getItem('jiaowu.zf.snapshot.v1')).toBeNull()
    expect(native.remove).toHaveBeenCalledWith({ key: 'jiaowu.zf.snapshot.v1' })
  })

  it('解密完成前的写入不会被磁盘旧值覆盖，且会在就绪后补写', async () => {
    let release
    native.loadAll.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          release = () => resolve({ entries: { 'jiaowu.data.v1.grades': '{"old":true}' } })
        })
    )
    const ready = ensureSecureCache()
    writeSecure('jiaowu.data.v1.grades', '{"new":true}')
    release()
    await ready
    expect(readSecure('jiaowu.data.v1.grades')).toBe('{"new":true}')
    expect(native.put).toHaveBeenCalledWith({
      key: 'jiaowu.data.v1.grades',
      value: '{"new":true}'
    })
  })

  it('解密期间清除会阻止旧值回填、等待清理，并保留之后的新写入', async () => {
    const key = 'jiaowu.data.v1.grades'
    let load
    native.loadAll.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          load = () => resolve({ entries: { [key]: 'old' } })
        })
    )
    const ready = ensureSecureCache()
    writeSecure(key, 'queued')
    const cleared = clearSecure(['jiaowu.data.v1.'])
    expect(readSecure(key)).toBeNull()
    writeSecure(key, 'new')
    load()
    await ready
    expect(await cleared).toBe(true)
    expect(readSecure(key)).toBe('new')
    expect(native.clear).toHaveBeenCalledOnce()
    expect(native.put).toHaveBeenLastCalledWith({ key, value: 'new' })
    expect(native.put.mock.invocationCallOrder.at(-1)).toBeGreaterThan(
      native.clear.mock.invocationCallOrder[0]
    )
  })

  it('清除等待在途写入，单项删除失败仍尝试全部前缀并返回失败', async () => {
    await ensureSecureCache()
    let finishWrite
    native.put.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          finishWrite = resolve
        })
    )
    writeSecure('jiaowu.zf.snapshot.v1', 'old')
    native.clear.mockRejectedValueOnce(new Error('disk unavailable'))
    const cleared = clearSecure()
    expect(native.clear).not.toHaveBeenCalled()
    finishWrite()
    expect(await cleared).toBe(false)
    expect(native.clear.mock.calls.map(([arg]) => arg.prefix)).toEqual(SECURE_PREFIXES)
    expect(readSecure('jiaowu.zf.snapshot.v1')).toBeNull()
  })

  it('清除后再次启动无法从原生缓存或迁移失败的旧明文读回数据', async () => {
    const disk = {
      'jiaowu.zf.snapshot.v1': 'schedule',
      'jiaowu.data.v1.grades': 'grades',
      'jiaowu.portal.v1.notices.index': 'notices'
    }
    native.loadAll.mockImplementation(async () => ({ entries: { ...disk } }))
    native.clear.mockImplementation(async ({ prefix }) => {
      for (const key of Object.keys(disk)) if (key.startsWith(prefix)) delete disk[key]
    })
    await ensureSecureCache()
    localStorage.setItem('jiaowu.data.v1.messages', 'legacy')
    localStorage.setItem('jiaowu.theme', 'dark')
    expect(await clearSecure()).toBe(true)
    resetSecureMirror()
    await ensureSecureCache()
    expect(secureKeys()).toEqual([])
    expect(localStorage.getItem('jiaowu.data.v1.messages')).toBeNull()
    expect(localStorage.getItem('jiaowu.theme')).toBe('dark')
  })

  it('旧明文删除受阻时仍尝试全部原生前缀，返回部分失败', async () => {
    await ensureSecureCache()
    const key = 'jiaowu.data.v1.messages'
    const removeItem = vi.fn(() => {
      throw new Error('storage blocked')
    })
    vi.stubGlobal('localStorage', { length: 1, key: () => key, removeItem })
    try {
      expect(await clearSecure()).toBe(false)
      expect(native.clear).toHaveBeenCalledTimes(SECURE_PREFIXES.length)
      expect(removeItem).toHaveBeenCalledWith(key)
    } finally {
      vi.unstubAllGlobals()
    }
  })

  it('清理等待已经开始的迁移，不从迁移回填镜像', async () => {
    const key = 'jiaowu.portal.v1.notices.index'
    localStorage.setItem(key, 'legacy')
    let finish
    native.put.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          finish = resolve
        })
    )
    const ready = ensureSecureCache()
    await vi.waitFor(() => expect(native.put).toHaveBeenCalledOnce())
    const cleared = clearSecure()
    expect(native.clear).not.toHaveBeenCalled()
    finish()
    await ready
    expect(await cleared).toBe(true)
    expect(readSecure(key)).toBeNull()
    expect(localStorage.getItem(key)).toBeNull()
  })

  it('只认三类个人数据前缀，主题等偏好不迁移', () => {
    expect(isSecureKey('jiaowu.zf.snapshot.v1')).toBe(true)
    expect(isSecureKey('jiaowu.data.v1.grades')).toBe(true)
    expect(isSecureKey('jiaowu.portal.v1.notices.index')).toBe(true)
    expect(isSecureKey('jiaowu.theme')).toBe(false)
    expect(isSecureKey('jiaowu.cache.public.v1.list.tzgg')).toBe(false)
    expect(SECURE_PREFIXES).toHaveLength(3)
  })

  it('键名列表按前缀过滤', async () => {
    await ensureSecureCache()
    writeSecure('jiaowu.data.v1.grades', 'a')
    writeSecure('jiaowu.portal.v1.x', 'b')
    expect(secureKeys(['jiaowu.data.v1.'])).toEqual(['jiaowu.data.v1.grades'])
  })
})
