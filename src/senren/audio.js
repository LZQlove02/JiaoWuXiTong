import { isSenrenSoundEnabled } from '../utils/senrenSound'

// 所有彩蛋语音随包发布；import.meta.glob 让 Vite 统一处理 URL 与打包
const voiceModules = import.meta.glob('../assets/senren/voices/*.{ogg,mp3}', {
  eager: true,
  query: '?url',
  import: 'default'
})

const voiceUrls = Object.entries(voiceModules).reduce((result, [key, url]) => {
  const name = key.split('/').pop()
  if (name) result[name] = url
  return result
}, {})

const murasameVoiceNames = Object.keys(voiceUrls).filter(
  (name) => name.startsWith('murasame_') || name.startsWith('murasame-line-')
)

// 角色点击：3 段指定语音 + 42 段丛雨语音
const characterVoiceNames = [
  'tab-grade.mp3',
  'tab-schedule.mp3',
  'tab-home.mp3',
  ...murasameVoiceNames
]

const tabVoiceNames = {
  home: 'tab-home.mp3',
  schedule: 'tab-schedule.mp3',
  grades: 'tab-grade.mp3'
}

let player = null

function ensurePlayer() {
  if (player) return player
  if (typeof window === 'undefined' || typeof window.Audio === 'undefined') return null
  player = new window.Audio()
  return player
}

function randomOf(list) {
  if (!list.length) return ''
  return list[Math.floor(Math.random() * list.length)]
}

function play(name) {
  if (!name || !isSenrenSoundEnabled()) return
  const url = voiceUrls[name]
  if (!url) return
  const audio = ensurePlayer()
  if (!audio) return
  try {
    audio.pause()
    audio.currentTime = 0
    audio.src = url
    const playing = audio.play()
    if (playing && playing.catch) playing.catch(() => {})
  } catch (error) {
    // 浏览器阻止播放时保持静音，不影响主题
  }
}

export function playCharacterVoice() {
  play(randomOf(characterVoiceNames))
}

export function playGreetingVoice() {
  play(randomOf(murasameVoiceNames))
}

export function playTabVoice(key) {
  play(tabVoiceNames[key] || randomOf(murasameVoiceNames))
}

export function stopSenrenVoice() {
  if (!player) return
  try {
    player.pause()
    player.removeAttribute('src')
  } catch (error) {
    // 忽略
  }
}
