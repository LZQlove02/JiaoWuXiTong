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
    clearSecure(['jiaowu.data.v1.'])
    expect(readSecure('jiaowu.data.v1.grades')).toBeNull()
    expect(readSecure('jiaowu.portal.v1.notices.index')).toBe('c')
    expect(native.clear).toHaveBeenCalledWith({ prefix: 'jiaowu.data.v1.' })
  })

  it('单条删除同时清镜像与磁盘', async () => {
    await ensureSecureCache()
    writeSecure('jiaowu.zf.snapshot.v1', 'x')
    removeSecure('jiaowu.zf.snapshot.v1')
    expect(readSecure('jiaowu.zf.snapshot.v1')).toBeNull()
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
