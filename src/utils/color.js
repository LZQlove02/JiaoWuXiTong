// 课表课程块用色来自调色板或历史缓存，浅色背景上的白字可能低于 4.5:1。
// 这里按相对亮度选择黑/白文字，保证小字号课程名与教室可读。
export function readableTextColor(background) {
  const hex = normalizeHex(background)
  if (!hex) return '#FFFFFF'

  const channels = [0, 2, 4].map((index) => parseInt(hex.slice(index, index + 2), 16) / 255)
  const linear = channels.map((value) =>
    value <= 0.03928 ? value / 12.92 : Math.pow((value + 0.055) / 1.055, 2.4)
  )
  const luminance = 0.2126 * linear[0] + 0.7152 * linear[1] + 0.0722 * linear[2]

  // 白字对比度不足时改用黑字；两种颜色都失败时黑字仍是最优解
  return 1.05 / (luminance + 0.05) >= 4.5 ? '#FFFFFF' : '#000000'
}

function normalizeHex(background) {
  const input = String(background || '')
    .trim()
    .toLowerCase()
  if (!/^#[0-9a-f]{3}([0-9a-f]{3})?$/.test(input)) return ''
  const value = input.slice(1)
  if (value.length === 3) {
    return value
      .split('')
      .map((char) => char + char)
      .join('')
  }
  return value
}
