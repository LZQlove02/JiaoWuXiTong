import { beforeEach, describe, expect, it } from 'vitest'
import { createPinia, setActivePinia } from 'pinia'

import { useUiStore } from '../src/stores/ui'
import { isSenrenUnlocked, lockSenren, unlockSenren } from '../src/utils/easterEgg'
import { isSenrenSoundEnabled, setSenrenSoundEnabled } from '../src/utils/senrenSound'

describe('彩蛋主题', () => {
  beforeEach(() => {
    localStorage.clear()
    setActivePinia(createPinia())
    delete document.documentElement.dataset.skin
    delete document.documentElement.dataset.theme
  })

  it('未解锁时不能启用彩蛋皮肤', () => {
    const ui = useUiStore()
    expect(isSenrenUnlocked()).toBe(false)

    ui.setSkin('senren')

    expect(ui.skin).toBe('default')
    expect(ui.effectiveSkin).toBe('default')
    expect(document.documentElement.dataset.skin).toBeUndefined()
  })

  it('解锁后可启用彩蛋皮肤并持久化', () => {
    unlockSenren()
    const ui = useUiStore()

    ui.setSkin('senren')

    expect(ui.effectiveSkin).toBe('senren')
    expect(document.documentElement.dataset.skin).toBe('senren')
    expect(localStorage.getItem('jiaowu.skin')).toBe('senren')

    ui.setSkin('default')

    expect(ui.effectiveSkin).toBe('default')
    expect(document.documentElement.dataset.skin).toBeUndefined()
  })

  it('隐藏彩蛋后回退默认皮肤', () => {
    unlockSenren()
    const ui = useUiStore()
    ui.setSkin('senren')

    lockSenren()
    ui.setSkin('default')

    expect(isSenrenUnlocked()).toBe(false)
    expect(ui.effectiveSkin).toBe('default')
  })

  it('彩蛋语音默认开启，可单独关闭', () => {
    expect(isSenrenSoundEnabled()).toBe(true)

    setSenrenSoundEnabled(false)

    expect(isSenrenSoundEnabled()).toBe(false)
    expect(localStorage.getItem('jiaowu.senren.sound')).toBe('0')

    setSenrenSoundEnabled(true)

    expect(isSenrenSoundEnabled()).toBe(true)
  })

  it('角色选择默认丛雨，可切换并持久化', () => {
    const ui = useUiStore()
    expect(ui.senrenCharacter).toBe('murasame')

    ui.setSenrenCharacter('fangno')

    expect(ui.senrenCharacter).toBe('fangno')
    expect(localStorage.getItem('jiaowu.senren.character')).toBe('fangno')

    ui.setSenrenCharacter('unknown')

    expect(ui.senrenCharacter).toBe('murasame')
  })
})
