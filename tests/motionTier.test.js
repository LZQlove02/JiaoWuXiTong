import { describe, expect, it } from 'vitest'

import { resolveMotionTier } from '../src/utils/motionTier'

describe('动效分级', () => {
  it('系统减弱动效时优先落到 off', () => {
    expect(resolveMotionTier({ reduced: true, cores: 8, memory: 8 })).toBe('off')
  })

  it('低核心或低内存设备使用 lite', () => {
    expect(resolveMotionTier({ cores: 2, memory: 8 })).toBe('lite')
    expect(resolveMotionTier({ cores: 8, memory: 1 })).toBe('lite')
  })

  it('4 核以上且内存足够时使用完整动效', () => {
    expect(resolveMotionTier({ cores: 4, memory: 4 })).toBe('full')
    expect(resolveMotionTier({ cores: 8, memory: 0 })).toBe('full')
  })

  it('设备信息不足时保守使用 lite', () => {
    expect(resolveMotionTier()).toBe('lite')
    expect(resolveMotionTier({ cores: 0, memory: 0 })).toBe('lite')
  })
})
