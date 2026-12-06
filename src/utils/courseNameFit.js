// 课程名的可见行数决策：纯函数，便于单测（真实布局在 happy-dom 里量不出来）。
//
// 背景：课表格子高度由节次跨度决定（1-2 节只有 115px），而课程名最长到 20 字。
// 系统字体放大到 1.5 倍后行高随之变大，固定行数会把名字硬裁掉半行。
// 策略按优先级：
//   1. 课程名完整显示（含教室）—— 放得下就一行不裁；
//   2. 教室让位 —— 隐藏教室信息换一行空间，仍优先保证课程名完整；
//   3. 都放不下才截断，交给省略号提示，完整名称在课程详情页。
//
// @param {object} input
// @param {number} input.naturalLines 不截断时课程名占的行数
// @param {number} input.lineHeight 当前字号下的行高（px）
// @param {number} input.innerHeight 格子内部可用高度（已扣除内边距）
// @param {number} input.roomHeight 教室一行的高度（含与课程名的间距）
// @returns {{ lines: number, compact: boolean }}
export function decideNameFit({ naturalLines, lineHeight, innerHeight, roomHeight }) {
  const lines = Math.max(1, Math.ceil(Number(naturalLines) || 1))
  const height = Number(lineHeight) || 0
  const inner = Number(innerHeight) || 0
  const room = Math.max(0, Number(roomHeight) || 0)
  // 量不出布局（宽度/行高为 0，或尚未挂载）时按「不裁」处理，首帧不会误删文字
  if (height <= 0 || inner <= 0) return { lines, compact: false }

  const linesWithRoom = Math.floor((inner - room) / height)
  if (lines <= linesWithRoom) return { lines, compact: false }

  const linesWithoutRoom = Math.floor(inner / height)
  if (lines <= linesWithoutRoom) {
    // 教室让位能把课程名放全：优先课程名，教室本来也是次要信息
    return { lines, compact: true }
  }
  // 仍放不下：能放几行放几行，由 CSS 省略号提示被截断
  return { lines: Math.max(1, linesWithoutRoom || linesWithRoom), compact: true }
}
