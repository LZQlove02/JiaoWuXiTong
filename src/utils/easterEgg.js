const UNLOCK_KEY = 'jiaowu.easter.senren'

// 彩蛋只影响本机视觉，不随退出登录清除
export function isSenrenUnlocked() {
  try {
    return localStorage.getItem(UNLOCK_KEY) === '1'
  } catch (error) {
    return false
  }
}

export function unlockSenren() {
  try {
    localStorage.setItem(UNLOCK_KEY, '1')
  } catch (error) {
    // 存储不可用时只在本次会话内可见，不阻断解锁反馈
  }
}

export function lockSenren() {
  try {
    localStorage.removeItem(UNLOCK_KEY)
  } catch (error) {
    // 同上
  }
}
