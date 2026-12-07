import { isSenrenSoundEnabled } from '../utils/senrenSound'
import homeTabOverrideUrl from '../assets/senren/voices/202612071518.MP3?url'

// 需求指定的本机绝对路径：按原样保留，运行时再转换为可播放的 file URL。
// Android WebView / 浏览器无法读取 Windows 盘符，失败时回退到同内容的随包副本。
const STARTUP_AUDIO_PATH = 'D:\\桌面\\murasame_yuzu.ogg'
const HOME_TAB_AUDIO_PATH = 'D:\\桌面\\202612071518.MP3'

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

const bundledStartupUrl = voiceUrls['murasame_yuzu.ogg']

// 角色点击：3 段指定语音 + 42 段丛雨语音
const characterVoiceNames = [
  'tab-grade.mp3',
  'tab-schedule.mp3',
  'tab-home.mp3',
  ...murasameVoiceNames
]

// 首页点击已单独指向 HOME_TAB_AUDIO_PATH，这里只保留课表 / 成绩的原有音效
const tabVoiceNames = {
  schedule: 'tab-schedule.mp3',
  grades: 'tab-grade.mp3'
}

let player = null
let playSeq = 0
let startupPlayed = false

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

function toFileUrl(path) {
  const normalized = String(path).replace(/\\/g, '/')
  const absolute = normalized.startsWith('/') ? normalized : `/${normalized}`
  return encodeURI(`file://${absolute}`)
}

// 只有以 file: 打开的桌面壳才能读取 Windows 盘符；Capacitor / 浏览器直接使用随包副本。
function sourceCandidates(path, bundledUrl) {
  const sources = []
  if (typeof window !== 'undefined' && window.location.protocol === 'file:') {
    try {
      sources.push(toFileUrl(path))
    } catch (error) {
      // 路径无法转成 URL 时直接使用随包副本
    }
  }
  if (bundledUrl) sources.push(bundledUrl)
  return sources
}

// 依序尝试候选音源：绝对路径失败自动回退到随包副本，全部失败则保持静默。
function playSources(sources) {
  if (!isSenrenSoundEnabled()) return
  const list = Array.isArray(sources) ? sources.filter(Boolean) : []
  if (!list.length) return
  let audio = null
  try {
    audio = ensurePlayer()
  } catch (error) {
    return
  }
  if (!audio) return
  const seq = ++playSeq
  let index = 0

  const tryNext = () => {
    if (seq !== playSeq || index >= list.length) return
    const url = list[index]
    index += 1
    let settled = false
    const fallback = () => {
      audio.removeEventListener('error', fallback)
      if (settled || seq !== playSeq) return
      settled = true
      tryNext()
    }
    audio.addEventListener('error', fallback, { once: true })
    try {
      audio.pause()
      audio.currentTime = 0
      audio.src = url
      const playing = audio.play()
      if (playing && playing.then) {
        playing
          .then(() => {
            if (settled || seq !== playSeq) {
              audio.removeEventListener('error', fallback)
              return
            }
            settled = true
            audio.removeEventListener('error', fallback)
          })
          .catch(fallback)
      }
    } catch (error) {
      fallback()
    }
  }

  tryNext()
}

function play(name) {
  if (!name) return
  const url = voiceUrls[name]
  if (!url) return
  playSources([url])
}

export function playCharacterVoice() {
  play(randomOf(characterVoiceNames))
}

export function playGreetingVoice() {
  play(randomOf(murasameVoiceNames))
}

// 隐藏主题启动音：仅应用启动时尝试一次，路径不可用则回退到随包副本。
export function playStartupVoice() {
  if (startupPlayed) return
  startupPlayed = true
  playSources(sourceCandidates(STARTUP_AUDIO_PATH, bundledStartupUrl))
}

export function playTabVoice(key) {
  if (key === 'home') {
    playSources(sourceCandidates(HOME_TAB_AUDIO_PATH, homeTabOverrideUrl))
    return
  }
  play(tabVoiceNames[key] || randomOf(murasameVoiceNames))
}
