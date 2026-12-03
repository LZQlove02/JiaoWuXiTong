import { describe, expect, it } from 'vitest'
import { withTimeout } from '../src/utils/timeout'

describe('有界等待', () => {
  it('原 Promise 先完成时取原结果', async () => {
    await expect(withTimeout(Promise.resolve('ok'), 50, 'fallback')).resolves.toBe('ok')
  })

  it('超时后返回兜底值，不会一直挂着', async () => {
    const pending = new Promise(() => {})
    await expect(withTimeout(pending, 10, 'fallback')).resolves.toBe('fallback')
  })

  it('兜底值支持函数形式', async () => {
    const pending = new Promise(() => {})
    await expect(withTimeout(pending, 10, () => 'from-fn')).resolves.toBe('from-fn')
  })

  it('原 Promise 拒绝时仍抛原错误', async () => {
    await expect(withTimeout(Promise.reject(new Error('boom')), 50, 'x')).rejects.toThrow('boom')
  })
})
