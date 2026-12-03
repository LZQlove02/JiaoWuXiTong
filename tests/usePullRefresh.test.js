import { describe, expect, it } from 'vitest'
import { refreshResultState } from '../src/composables/usePullRefresh'

describe('下拉刷新的结果状态', () => {
  it('异常结果原样保留，避免被当成刷新成功', () => {
    expect(refreshResultState('failed')).toBe('failed')
    expect(refreshResultState('offline')).toBe('offline')
    expect(refreshResultState('expired')).toBe('expired')
  })

  it('成功与未知结果统一收敛为完成态', () => {
    expect(refreshResultState('done')).toBe('done')
    expect(refreshResultState(undefined)).toBe('done')
    expect(refreshResultState('anything')).toBe('done')
  })
})
