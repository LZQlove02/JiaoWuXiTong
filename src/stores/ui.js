import { defineStore } from 'pinia'
import { computed, ref } from 'vue'
import { Capacitor, registerPlugin } from '@capacitor/core'
import { StatusBar, Style } from '@capacitor/status-bar'
import {
  isSenrenUnlocked,
  lockSenren as persistSenrenLock,
  unlockSenren as persistSenrenUnlock
} from '../utils/easterEgg'
import { SENREN_CHARACTER_KEYS } from '../senren/characterKeys'
import { SENREN_PALETTE } from '../senren/palette'

const AppTheme = registerPlugin('AppTheme')
const STORAGE_KEY = 'jiaowu.theme'
const SKIN_KEY = 'jiaowu.skin'
const CHARACTER_KEY = 'jiaowu.senren.character'

export const useUiStore = defineStore('ui', () => {
  const theme = ref('system')
  // 彩蛋皮肤叠在浅/深色之上：data-theme 仍只负责 light / dark，
  // data-skin 负责和风装饰，避免影响系统栏、桌面组件等既有 light/dark 判断。
  const skin = ref('default')
  // 解锁态放进响应式状态：设置页与 effectiveSkin 都跟随它，避免各处重复读 localStorage
  const senrenUnlocked = ref(isSenrenUnlocked())
  const senrenCharacter = ref(readSavedCharacter())
  // 跟随系统时，用 WebView 的 prefers-color-scheme 作为唯一深浅色来源；
  // 桌面组件也取这个结果，避免原生 uiMode 与 App 内主题判断不一致。
  const systemDark = ref(window.matchMedia('(prefers-color-scheme: dark)').matches)
  const tabBarVisible = ref(false)
  const overlayCloser = ref(null)
  const hasOverlay = computed(() => Boolean(overlayCloser.value))

  function setOverlayCloser(closer) {
    overlayCloser.value = closer
  }

  // 可选传入 closer：只有当前浮层仍是这个 closer 时才清空，
  // 避免关闭动画结束时误清新打开的浮层（如更新弹窗）
  function clearOverlayCloser(closer) {
    if (closer && overlayCloser.value !== closer) return
    overlayCloser.value = null
  }

  function closeOverlay() {
    const closer = overlayCloser.value
    overlayCloser.value = null
    if (typeof closer === 'function') closer()
  }

  function resolveTheme(value) {
    if (value === 'light' || value === 'dark') return value
    return systemDark.value ? 'dark' : 'light'
  }

  // App 当前实际生效的深浅色（跟随系统时已解析成 light / dark）
  const effectiveTheme = computed(() => resolveTheme(theme.value))
  // 未解锁或未选择时一律回退到默认皮肤
  const effectiveSkin = computed(() =>
    skin.value === 'senren' && senrenUnlocked.value ? 'senren' : 'default'
  )

  function backgroundColors(resolved) {
    if (effectiveSkin.value === 'senren') return SENREN_PALETTE[resolved].bg
    return resolved === 'dark' ? '#0f1216' : '#f5f6f8'
  }

  async function syncStatusBar(resolved) {
    if (!Capacitor.isNativePlatform()) return
    try {
      await StatusBar.setOverlaysWebView({ overlay: false })
      await StatusBar.setBackgroundColor({
        color: backgroundColors(resolved)
      })
      await StatusBar.setStyle({
        style: resolved === 'dark' ? Style.Dark : Style.Light
      })
    } catch (error) {
      // 状态栏在部分设备上不可控，忽略即可
    }
    try {
      await AppTheme.setNavigationBar({
        dark: resolved === 'dark',
        color: navBarColor(resolved)
      })
    } catch (error) {
      // 导航栏在部分设备上不可控，忽略即可
    }
  }

  // 系统导航栏不归 StatusBar 插件管理：TabBar 通栏时用其卡片底色，
  // 其余情况与页面背景一致，避免底部出现色差条
  function navBarColor(resolved) {
    const fullWidthTab = tabBarVisible.value && window.innerWidth < 768
    if (fullWidthTab) {
      if (effectiveSkin.value === 'senren') return SENREN_PALETTE[resolved].card
      return resolved === 'dark' ? '#171b20' : '#ffffff'
    }
    return backgroundColors(resolved)
  }

  function applyTheme() {
    const resolved = resolveTheme(theme.value)
    document.documentElement.dataset.theme = resolved
    if (effectiveSkin.value === 'senren') {
      document.documentElement.dataset.skin = 'senren'
    } else {
      delete document.documentElement.dataset.skin
    }
    // 与 index.html 的首帧预置保持一致，运行时切换也同步浏览器主题色
    const meta = document.querySelector('meta[name="theme-color"]')
    if (meta) meta.setAttribute('content', backgroundColors(resolved))
    syncStatusBar(resolved)
  }

  // 存储被禁用或配额异常时读取会抛错：读不到就按默认的「跟随系统」处理，
  // 不能让主题初始化中断，否则状态栏与导航栏也不会同步
  function readSavedTheme() {
    try {
      return localStorage.getItem(STORAGE_KEY)
    } catch (error) {
      return null
    }
  }

  function readSavedSkin() {
    try {
      return localStorage.getItem(SKIN_KEY)
    } catch (error) {
      return null
    }
  }

  function readSavedCharacter() {
    try {
      const value = localStorage.getItem(CHARACTER_KEY)
      return SENREN_CHARACTER_KEYS.includes(value) ? value : 'murasame'
    } catch (error) {
      return 'murasame'
    }
  }

  function setSenrenCharacter(key) {
    const next = SENREN_CHARACTER_KEYS.includes(key) ? key : 'murasame'
    senrenCharacter.value = next
    try {
      localStorage.setItem(CHARACTER_KEY, next)
    } catch (error) {
      // 存储不可用时只在本次会话内生效
    }
  }

  function initTheme() {
    const saved = readSavedTheme()
    if (saved === 'light' || saved === 'dark' || saved === 'system') {
      theme.value = saved
    }
    senrenUnlocked.value = isSenrenUnlocked()
    if (readSavedSkin() === 'senren' && senrenUnlocked.value) {
      skin.value = 'senren'
    }
    applyTheme()
    window.matchMedia('(prefers-color-scheme: dark)').addEventListener('change', (event) => {
      systemDark.value = event.matches
      if (theme.value === 'system') applyTheme()
    })
    // 横屏/平板时 TabBar 不再通栏，导航栏颜色需要重新判定
    window.addEventListener('resize', refreshNavBar)
    window.matchMedia('(min-width: 768px)').addEventListener('change', refreshNavBar)
    window.addEventListener('orientationchange', () => {
      setTimeout(refreshNavBar, 200)
    })
  }

  function refreshNavBar() {
    if (tabBarVisible.value) syncStatusBar(resolveTheme(theme.value))
  }

  function setTheme(value) {
    theme.value = value
    // 写入失败时主题只在本次会话生效，不影响本次切换
    try {
      localStorage.setItem(STORAGE_KEY, value)
    } catch (error) {
      // 存储不可用，静默忽略
    }
    applyTheme()
  }

  function setSkin(value) {
    const next = value === 'senren' && senrenUnlocked.value ? 'senren' : 'default'
    skin.value = next
    try {
      localStorage.setItem(SKIN_KEY, next)
    } catch (error) {
      // 存储不可用，静默忽略
    }
    applyTheme()
  }

  function unlockSenren() {
    persistSenrenUnlock()
    senrenUnlocked.value = true
    // 解锁会改变 effectiveSkin 的判定，刷新一次让 data-skin 与状态栏保持一致
    applyTheme()
  }

  // 隐藏彩蛋：解锁标记与皮肤选择必须一起回退，避免留下「已锁定但仍选中 senren」的脏状态
  function disableSenren() {
    persistSenrenLock()
    senrenUnlocked.value = false
    setSkin('default')
  }

  function setTabBarVisible(value) {
    const next = Boolean(value)
    if (tabBarVisible.value === next) return
    tabBarVisible.value = next
    syncStatusBar(resolveTheme(theme.value))
  }

  return {
    theme,
    effectiveTheme,
    skin,
    effectiveSkin,
    senrenUnlocked,
    senrenCharacter,
    tabBarVisible,
    setTabBarVisible,
    hasOverlay,
    setOverlayCloser,
    clearOverlayCloser,
    closeOverlay,
    initTheme,
    setTheme,
    setSkin,
    unlockSenren,
    disableSenren,
    setSenrenCharacter
  }
})
