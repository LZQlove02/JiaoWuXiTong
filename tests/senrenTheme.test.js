import { beforeEach, describe, expect, it } from 'vitest'
import { createPinia, setActivePinia } from 'pinia'

import { useUiStore } from '../src/stores/ui'
import { isSenrenUnlocked } from '../src/utils/easterEgg'
import { isSenrenSoundEnabled, setSenrenSoundEnabled } from '../src/utils/senrenSound'
import { SENREN_CHARACTER_DEFS } from '../src/senren/characterKeys'
import { SENREN_CHARACTERS } from '../src/senren/characters'
import { SENREN_COURSE_COLORS } from '../src/senren/palette'
import { buildCourseTints, senrenCourseColorByTint } from '../src/senren/courseColor'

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
    const ui = useUiStore()
    ui.unlockSenren()

    expect(ui.senrenUnlocked).toBe(true)
    expect(isSenrenUnlocked()).toBe(true)

    ui.setSkin('senren')

    expect(ui.effectiveSkin).toBe('senren')
    expect(document.documentElement.dataset.skin).toBe('senren')
    expect(localStorage.getItem('jiaowu.skin')).toBe('senren')

    ui.setSkin('default')

    expect(ui.effectiveSkin).toBe('default')
    expect(document.documentElement.dataset.skin).toBeUndefined()
  })

  it('隐藏彩蛋时同时回退解锁标记与皮肤', () => {
    const ui = useUiStore()
    ui.unlockSenren()
    ui.setSkin('senren')

    ui.disableSenren()

    expect(isSenrenUnlocked()).toBe(false)
    expect(ui.senrenUnlocked).toBe(false)
    expect(ui.skin).toBe('default')
    expect(ui.effectiveSkin).toBe('default')
    expect(document.documentElement.dataset.skin).toBeUndefined()
    expect(localStorage.getItem('jiaowu.skin')).toBe('default')
  })

  it('initTheme 只在已解锁时恢复彩蛋皮肤', () => {
    localStorage.setItem('jiaowu.easter.senren', '1')
    localStorage.setItem('jiaowu.skin', 'senren')
    const ui = useUiStore()

    ui.initTheme()

    expect(ui.senrenUnlocked).toBe(true)
    expect(ui.effectiveSkin).toBe('senren')
    expect(document.documentElement.dataset.skin).toBe('senren')
  })

  it('已锁定但存储残留 senren 时回退默认皮肤', () => {
    localStorage.setItem('jiaowu.skin', 'senren')
    const ui = useUiStore()

    ui.initTheme()

    expect(ui.senrenUnlocked).toBe(false)
    expect(ui.effectiveSkin).toBe('default')
    expect(document.documentElement.dataset.skin).toBeUndefined()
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

  it('每个角色定义都有对应的立绘资源', () => {
    expect(SENREN_CHARACTERS.map((item) => item.key)).toEqual(
      SENREN_CHARACTER_DEFS.map((item) => item.key)
    )
    for (const character of SENREN_CHARACTERS) {
      expect(character.name).toBeTruthy()
      expect(character.src).toBeTruthy()
    }
  })

  it('课程色按清单顺序稳定分配且相邻不撞色', () => {
    const courses = Array.from({ length: 7 }, (_, index) => ({ id: `c${index + 1}` }))
    const tints = buildCourseTints(courses)

    expect([...tints.values()]).toEqual([0, 1, 2, 3, 4, 5, 0])
    for (let index = 1; index < courses.length; index += 1) {
      expect(tints.get(courses[index].id)).not.toBe(tints.get(courses[index - 1].id))
    }
    expect(senrenCourseColorByTint(6)).toBe(SENREN_COURSE_COLORS[0])
    expect(senrenCourseColorByTint(-1)).toBe(SENREN_COURSE_COLORS[5])
  })
})
