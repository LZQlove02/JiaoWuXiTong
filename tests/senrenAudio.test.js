import { beforeEach, describe, expect, it, vi } from 'vitest'

class FakeAudio {
  static instances = []

  constructor() {
    FakeAudio.instances.push(this)
    this.src = ''
    this.currentTime = 0
    this.listeners = new Map()
  }

  addEventListener(type, handler) {
    this.listeners.set(type, handler)
  }

  removeEventListener(type) {
    this.listeners.delete(type)
  }

  pause() {}

  play() {
    return Promise.resolve()
  }
}

describe('彩蛋音频覆盖', () => {
  beforeEach(() => {
    localStorage.clear()
    FakeAudio.instances = []
    vi.resetModules()
    vi.stubGlobal('Audio', FakeAudio)
  })

  it('首页点击使用指定音频', async () => {
    const audio = await import('../src/senren/audio')

    audio.playTabVoice('home')

    expect(FakeAudio.instances[0].src).toContain('202612071518')
  })

  it('课表与成绩 Tab 保持原有音效', async () => {
    const audio = await import('../src/senren/audio')

    audio.playTabVoice('schedule')
    expect(FakeAudio.instances[0].src).toContain('tab-schedule')

    audio.playTabVoice('grades')
    expect(FakeAudio.instances[0].src).toContain('tab-grade')
  })

  it('启动音仅首次调用生效', async () => {
    const audio = await import('../src/senren/audio')

    audio.playStartupVoice()
    const first = FakeAudio.instances[0].src

    expect(first).toContain('murasame_yuzu')

    audio.playStartupVoice()
    expect(FakeAudio.instances[0].src).toBe(first)
  })

  it('关闭彩蛋语音后不再播放', async () => {
    localStorage.setItem('jiaowu.senren.sound', '0')
    const audio = await import('../src/senren/audio')

    audio.playTabVoice('home')

    expect(FakeAudio.instances).toHaveLength(0)
  })
})
