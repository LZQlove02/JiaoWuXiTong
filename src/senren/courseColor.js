import { SENREN_COURSE_COLORS } from './palette'

// 学期课程清单里的稳定索引：同一门课固定取同一档，相邻课程不撞色。
// 索引同时写入桌面组件 payload，保证 App 与组件严格同色。
export function courseTintAt(index) {
  const size = SENREN_COURSE_COLORS.length
  const value = Number(index)
  if (!Number.isFinite(value)) return 0
  return ((Math.trunc(value) % size) + size) % size
}

export function buildCourseTints(courses) {
  const map = new Map()
  if (Array.isArray(courses)) {
    courses.forEach((course, index) => {
      if (course?.id) map.set(course.id, courseTintAt(index))
    })
  }
  return map
}

export function senrenCourseColorByTint(tint) {
  return SENREN_COURSE_COLORS[courseTintAt(tint)]
}
