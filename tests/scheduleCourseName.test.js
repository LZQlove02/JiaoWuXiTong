import { describe, expect, it } from 'vitest'
import { mapSchedule } from '../src/api/zf'

const term = {
  xnm: '2026',
  xqm: '3',
  label: '2026-2027 学年第一学期',
  startDate: '2026-08-31',
  isCurrent: true
}

function kb(overrides) {
  return { jcs: '1-2', xqj: 1, cdmc: '笃行楼A101', zcd: '1-16', ...overrides }
}

// 课程名空白是「课表看起来少一节课」最常见的原因：接口字段缺失、教师排课占位、
// 名称只有空白字符。这里锁定行为：不静默丢弃、不留空字符串、不截断。
describe('课表课程名容错', () => {
  it('kcmc 为空时保留该节课，名称回退到课程代码', () => {
    const { courses, sessions } = mapSchedule({ kbList: [kb({ kch: 'X1', kcmc: '' })] }, term)
    expect(sessions).toHaveLength(1)
    expect(courses).toHaveLength(1)
    expect(courses[0].name).toBe('X1')
  })

  it('kcmc 只有空白字符时同样保留，不把空白当课程名', () => {
    const { courses, sessions } = mapSchedule({ kbList: [kb({ kch: 'X2', kcmc: '　 ' })] }, term)
    expect(sessions).toHaveLength(1)
    expect(courses[0].name).toBe('X2')
  })

  it('kcmc 与 kch 都为空时才跳过（无法识别的一行）', () => {
    const { sessions } = mapSchedule({ kbList: [kb({ kch: '', kcmc: '' })] }, term)
    expect(sessions).toHaveLength(0)
  })

  it('名称首尾空白被清理，避免格子里出现看不见的空行', () => {
    const { courses } = mapSchedule({ kbList: [kb({ kch: 'X3', kcmc: '  高等数学  ' })] }, term)
    expect(courses[0].name).toBe('高等数学')
  })

  it('超长课程名原样保留，不在解析层截断（显示裁剪交给页面）', () => {
    const longName = '毛泽东思想和中国特色社会主义理论体系概论（含实践教学环节）'
    const { courses } = mapSchedule({ kbList: [kb({ kch: 'X4', kcmc: longName })] }, term)
    expect(courses[0].name).toBe(longName)
  })

  it('同一课程多个上课段合并为一门课，名称完整且只出现一次', () => {
    const { courses, sessions } = mapSchedule(
      {
        kbList: [
          kb({ kch: 'X5', kcmc: '大学英语', jcs: '1-2', xqj: 1 }),
          kb({ kch: 'X5', kcmc: '大学英语', jcs: '3-4', xqj: 3 })
        ]
      },
      term
    )
    expect(courses).toHaveLength(1)
    expect(courses[0].name).toBe('大学英语')
    expect(sessions).toHaveLength(2)
    // 每节课都必须能在 courses 里找到对应课程，否则页面只能显示兜底文案
    const ids = new Set(courses.map((course) => course.id))
    expect(sessions.every((session) => ids.has(session.courseId))).toBe(true)
  })

  it('名称里的特殊字符与英文原样保留', () => {
    const { courses } = mapSchedule(
      { kbList: [kb({ kch: 'X6', kcmc: 'Vue.Js前端框架技术(A)' })] },
      term
    )
    expect(courses[0].name).toBe('Vue.Js前端框架技术(A)')
  })
})
