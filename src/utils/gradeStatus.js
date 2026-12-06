// 成绩状态判定：与 Android 端 GradeParser.classify 同一套规则。
//
// 为什么要有这份 JS 实现：界面用「不合格」决定标红，后台提醒用 Java 的同一判定决定是否推送。
// 两边规则不一致时会出现「页面显示及格却收到挂科提醒」这种矛盾，因此规则集中在这里，
// 并由 tests/fixtures/grade-status.json 驱动两端各自的测试，任何一端改规则都会被对拍出来。
export const GRADE_STATUS_PASS = 'pass'
export const GRADE_STATUS_FAIL = 'fail'
export const GRADE_STATUS_PENDING = 'pending'

// 明确不合格词优先判断，避免「不合格」被「合格」误判
const FAIL_WORDS = ['不及格', '不通过', '未通过', '不合格', '未合格', '缺考', '旷考']
const PASS_WORDS = ['合格', '通过', '优秀', '良好', '中等', '及格', '免修']

/**
 * @param {unknown} value 接口返回的成绩原文（数值或等级词）
 * @returns {'pass'|'fail'|'pending'}
 */
export function gradeStatus(value) {
  const text = String(value ?? '').trim()
  if (!text) return GRADE_STATUS_PENDING
  if (/^\d+(?:\.\d+)?$/.test(text)) {
    const score = Number(text)
    if (!Number.isFinite(score)) return GRADE_STATUS_PENDING
    return score < 60 ? GRADE_STATUS_FAIL : GRADE_STATUS_PASS
  }
  if (FAIL_WORDS.some((word) => text.includes(word))) return GRADE_STATUS_FAIL
  if (PASS_WORDS.some((word) => text.includes(word))) return GRADE_STATUS_PASS
  return GRADE_STATUS_PENDING
}

export function isFailedGrade(value) {
  return gradeStatus(value) === GRADE_STATUS_FAIL
}
