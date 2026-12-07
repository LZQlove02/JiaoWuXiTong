// 课表格子里的「课程名 / 地点」高度分配：纯函数，便于单测（真实布局在 happy-dom 里量不出来）。
//
// 背景：格子高度由节次跨度决定（1-2 节约 115px），而课程名最长到 20 字，
// 地点也可能是「官塘校区笃行楼T2-A507」这类长串，或多地点换行成 3-4 行。
// 现行策略（2026-12-07 起）改为**地点优先**：
//   1. 地点高度永远预留，任何情况下都不省略、不隐藏；
//   2. 课程名只吃「整格高度 − 地点高度」剩下的部分，按整行取整；
//   3. 课程名放不下时用省略号，完整名称在课程详情页与长按浮层里给。
// 地点若本身高过整格，由 Schedule.vue 降低地点字号（10→9→8px）兜底，而不是裁切文字。
//
// @param {object} input
// @param {number} input.naturalLines 不截断时课程名占的行数
// @param {number} input.lineHeight 当前字号下的行高（px）
// @param {number} input.innerHeight 格子内部可用高度（已扣除内边距）
// @param {number} input.roomHeight 地点区域的高度（含与课程名的间距，可为多行）
// @returns {{ lines: number }}
export function decideNameFit({ naturalLines, lineHeight, innerHeight, roomHeight }) {
  const lines = Math.max(1, Math.ceil(Number(naturalLines) || 1))
  const height = Number(lineHeight) || 0
  const inner = Number(innerHeight) || 0
  const room = Math.max(0, Number(roomHeight) || 0)
  // 量不出布局（宽度/行高为 0，或尚未挂载）时按「不裁」处理，首帧不会误删文字
  if (height <= 0 || inner <= 0) return { lines }

  const fit = Math.floor((inner - room) / height)
  return { lines: Math.min(lines, Math.max(1, fit)) }
}
