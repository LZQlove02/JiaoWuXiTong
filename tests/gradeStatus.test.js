import fs from 'node:fs'
import path from 'node:path'
import { describe, expect, it } from 'vitest'
import {
  GRADE_STATUS_FAIL,
  GRADE_STATUS_PASS,
  GRADE_STATUS_PENDING,
  gradeStatus
} from '../src/utils/gradeStatus'

// 与 Android 端 GradeStatusParityTest 共用同一份 fixture（android/app/build.gradle 已把该目录加入测试资源）
const fixture = JSON.parse(
  fs.readFileSync(path.resolve(process.cwd(), 'tests/fixtures/grade-status.json'), 'utf8')
)

describe('成绩状态判定：JS / Java 共享 fixture', () => {
  it('每个样本的判定都与 fixture 一致', () => {
    for (const item of fixture.cases) {
      expect({ score: item.score, status: gradeStatus(item.score) }).toEqual({
        score: item.score,
        status: item.status
      })
    }
  })

  it('数值边界：60 及格、59.5 不及格', () => {
    expect(gradeStatus('60')).toBe(GRADE_STATUS_PASS)
    expect(gradeStatus('59.5')).toBe(GRADE_STATUS_FAIL)
    expect(gradeStatus(60)).toBe(GRADE_STATUS_PASS)
  })

  it('未知文本按待公布处理，不会误判为合格', () => {
    expect(gradeStatus('待公布')).toBe(GRADE_STATUS_PENDING)
    expect(gradeStatus(null)).toBe(GRADE_STATUS_PENDING)
    expect(gradeStatus('')).toBe(GRADE_STATUS_PENDING)
  })
})
