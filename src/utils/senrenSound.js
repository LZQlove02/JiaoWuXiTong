const SOUND_KEY = 'jiaowu.senren.sound'

// 彩蛋语音默认开启，用户可在设置中单独关闭
export function isSenrenSoundEnabled() {
  try {
    return localStorage.getItem(SOUND_KEY) !== '0'
  } catch (error) {
    return true
  }
}

export function setSenrenSoundEnabled(enabled) {
  try {
    localStorage.setItem(SOUND_KEY, enabled ? '1' : '0')
  } catch (error) {
    // 存储不可用时只在本次会话内生效
  }
}
