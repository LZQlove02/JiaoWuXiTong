<template>
  <div class="page page--plain">
    <BackBar title="应用与隐私" />

    <h2 class="section-title">外观</h2>
    <section class="card">
      <div class="theme-row">
        <button
          v-for="option in themeOptions"
          :key="option.value"
          class="theme-btn"
          :class="{ 'is-active': ui.theme === option.value }"
          @click="ui.setTheme(option.value)"
        >
          {{ option.label }}
        </button>
      </div>

      <div v-if="ui.senrenUnlocked" class="skin-block">
        <div class="skin-label">
          <span>彩蛋主题</span>
          <span class="tiny">已解锁</span>
        </div>
        <div class="skin-row">
          <button
            class="skin-btn"
            :class="{ 'is-active': ui.effectiveSkin === 'default' }"
            @click="ui.setSkin('default')"
          >
            默认
          </button>
          <button
            class="skin-btn"
            :class="{ 'is-active': ui.effectiveSkin === 'senren' }"
            @click="ui.setSkin('senren')"
          >
            千恋万花
          </button>
        </div>
        <div class="skin-label skin-label--spaced">
          <span>角色立绘</span>
          <span class="tiny">仅彩蛋主题</span>
        </div>
        <div class="skin-row skin-row--characters">
          <button
            v-for="character in senrenCharacters"
            :key="character.key"
            class="skin-btn"
            :class="{ 'is-active': ui.senrenCharacter === character.key }"
            @click="ui.setSenrenCharacter(character.key)"
          >
            {{ character.name }}
          </button>
        </div>
        <label class="skin-sound">
          <input v-model="senrenSound" type="checkbox" @change="onSenrenSoundChange" />
          <span>彩蛋语音</span>
        </label>
        <p class="skin-note">
          和风夏日配色、四位角色立绘与语音；再次在「关于」页连续点击版本号 7 次可隐藏。
        </p>
      </div>
    </section>

    <h2 class="section-title">隐私与数据</h2>
    <section class="card settings">
      <router-link class="setting-row" to="/privacy">
        <span class="setting-left"><AppIcon name="shield" />隐私政策</span>
        <span class="setting-right">
          <span class="tiny">v{{ privacyVersion }}</span>
          <AppIcon name="chevron-right" />
        </span>
      </router-link>
      <router-link class="setting-row" to="/licenses">
        <span class="setting-left"><AppIcon name="copyright" />开源许可</span>
        <AppIcon name="chevron-right" />
      </router-link>
      <button class="setting-row" @click="openDisclaimer">
        <span class="setting-left"><AppIcon name="doc" />免责声明</span>
        <span class="tiny">v{{ disclaimerVersion }}</span>
      </button>
      <button class="setting-row" :disabled="clearing" @click="askClearData">
        <span class="setting-left"><AppIcon name="eraser" />清除本机个人数据</span>
        <span class="row-action">清除</span>
      </button>
      <button class="setting-row" :disabled="clearing" @click="askWithdrawPrivacy">
        <span class="setting-left"><AppIcon name="undo" />撤回隐私同意</span>
        <span class="row-action">撤回</span>
      </button>
      <p class="setting-note">
        清除本机个人数据会退出登录并删除本机缓存；撤回隐私同意还会停止处理，下次启动需重新阅读并同意。
      </p>
    </section>

    <h2 class="section-title">通用与帮助</h2>
    <section class="card settings">
      <div class="setting-row">
        <span class="setting-left"><AppIcon name="storage" />本地缓存</span>
        <span class="tiny">{{ storageLabel }}</span>
      </div>
      <button class="setting-row" :disabled="clearing" @click="clearCache">
        <span class="setting-left"><AppIcon name="trash" />清除缓存</span>
        <span class="row-action">{{ clearing ? '清理中…' : '清除' }}</span>
      </button>
      <button class="setting-row" :disabled="update.checking" @click="checkUpdate">
        <span class="setting-left"><AppIcon name="refresh" />检查更新</span>
        <span class="tiny">{{ updateLabel }}</span>
      </button>
      <router-link class="setting-row" to="/tutorial">
        <span class="setting-left"><AppIcon name="guide" />使用教程</span>
        <AppIcon name="chevron-right" />
      </router-link>
      <button class="setting-row" @click="showAbout">
        <span class="setting-left"><AppIcon name="info" />关于</span>
        <span v-if="update.currentVersion" class="tiny">v{{ update.currentVersion }}</span>
      </button>
      <router-link class="setting-row" to="/feedback">
        <span class="setting-left"><AppIcon name="mail" />意见反馈</span>
        <AppIcon name="chevron-right" />
      </router-link>
      <p class="setting-note">
        清除公开内容、成绩、消息、评教、通知等缓存及已下载附件和图片，保留登录状态、课表快照、主题与提醒设置。
      </p>
    </section>

    <transition name="fade">
      <div v-if="toast" class="toast">{{ toast }}</div>
    </transition>

    <ConsentGate
      v-if="disclaimerOpen"
      mode="reader"
      :clauses="DISCLAIMER_CLAUSES"
      title="使用前请阅读"
      subtitle="教务助手 · 免责声明"
      :version-text="`声明版本 v${DISCLAIMER_VERSION} · ${DISCLAIMER_DATE}`"
      @close="closeDisclaimer"
    />
    <transition name="modal">
      <ConfirmDialog
        v-if="confirm"
        :title="confirm.title"
        :message="confirm.message"
        :confirm-text="confirm.confirmText"
        :danger="confirm.danger"
        @confirm="runConfirm"
        @cancel="confirm = null"
      />
    </transition>
  </div>
</template>

<script setup>
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import { useRouter } from 'vue-router'
import { useUiStore } from '../stores/ui'
import { useAuthStore } from '../stores/auth'
import { useAcademicStore } from '../stores/academic'
import { clearPersonalCaches, clearPublicCaches } from '../utils/retention'
import { invalidateSessionRequests } from '../utils/sessionState'
import { useUpdateStore } from '../stores/update'
import {
  clearAuthDownloads,
  clearPublicDownloads,
  setKeepAlive as setKeepAliveNative
} from '../api/nativeHttp'
import { getStorageInfo } from '../native/supportBridge'
import { DISCLAIMER_CLAUSES, DISCLAIMER_DATE, DISCLAIMER_VERSION } from '../utils/disclaimer'
import { PRIVACY_VERSION, revokePrivacy } from '../utils/privacy'
import { revokeBackgroundConsent } from '../utils/backgroundConsent'
import { revokeKeepAliveConsent } from '../utils/keepAliveConsent'
import { estimateLocalStorageBytes, formatBytes } from '../utils/storage'
import { describeUpdateLabel } from '../utils/update'
import { isSenrenSoundEnabled, setSenrenSoundEnabled } from '../utils/senrenSound'
import { SENREN_CHARACTERS } from '../senren/characters'
import AppIcon from '../components/AppIcon.vue'
import BackBar from '../components/BackBar.vue'
import ConsentGate from '../components/ConsentGate.vue'
import ConfirmDialog from '../components/ConfirmDialog.vue'

const ui = useUiStore()
const auth = useAuthStore()
const update = useUpdateStore()
const router = useRouter()

const themeOptions = [
  { value: 'system', label: '跟随系统' },
  { value: 'light', label: '浅色' },
  { value: 'dark', label: '深色' }
]

const toast = ref('')
const clearing = ref(false)
const senrenSound = ref(isSenrenSoundEnabled())
const senrenCharacters = SENREN_CHARACTERS
const disclaimerOpen = ref(false)
const disclaimerVersion = DISCLAIMER_VERSION
const privacyVersion = PRIVACY_VERSION
const confirm = ref(null)
const localBytes = ref(0)
const nativeBytes = ref(0)

const storageLabel = computed(() => formatBytes(localBytes.value + nativeBytes.value))

const updateLabel = computed(() =>
  describeUpdateLabel({
    checking: update.checking,
    hasUpdate: update.hasUpdate,
    latestTag: update.latest?.tag || ''
  })
)

function showToast(message) {
  toast.value = message
  setTimeout(() => {
    toast.value = ''
  }, 1600)
}

function onSenrenSoundChange() {
  setSenrenSoundEnabled(senrenSound.value)
}

async function refreshStorage() {
  localBytes.value = estimateLocalStorageBytes()
  try {
    const info = await getStorageInfo()
    nativeBytes.value = Number(info?.totalBytes) || 0
  } catch (error) {
    nativeBytes.value = 0
  }
}

// 只读重读声明，不改变同意状态；返回键交给 ui store 关闭浮层
function openDisclaimer() {
  disclaimerOpen.value = true
  ui.setOverlayCloser(closeDisclaimer)
}

function closeDisclaimer() {
  disclaimerOpen.value = false
  ui.clearOverlayCloser()
}

onBeforeUnmount(() => {
  if (disclaimerOpen.value) ui.clearOverlayCloser()
})

function askClearData() {
  confirm.value = {
    title: '清除本机个人数据',
    message:
      '将退出登录并删除本机保存的会话、课表、成绩、通知缓存与桌面组件数据。学校服务器上的数据不受影响。',
    confirmText: '清除并退出',
    danger: true,
    action: 'clear'
  }
}

function askWithdrawPrivacy() {
  confirm.value = {
    title: '撤回隐私同意',
    message: '撤回后将停止处理并清除本机个人数据，下次启动需重新阅读并同意隐私政策。',
    confirmText: '撤回并清除',
    danger: true,
    action: 'withdraw'
  }
}

async function runConfirm() {
  const action = confirm.value?.action
  confirm.value = null
  if (!action || clearing.value) return
  clearing.value = true
  try {
    let cleared = await auth.logout()
    if (action === 'withdraw') {
      revokePrivacy()
      revokeBackgroundConsent()
      revokeKeepAliveConsent()
      try {
        await setKeepAliveNative(false)
      } catch (error) {
        cleared = false
      }
      if (cleared === false) window.alert('部分本机数据或后台服务未能清理，请重试。')
      window.location.reload()
      return
    }
    if (cleared === false) window.alert('部分本机个人数据未能清除，请重试。')
    else showToast('已清除本机个人数据')
    router.replace('/login')
  } catch (error) {
    window.alert(error?.message || '操作失败，请重试')
  } finally {
    clearing.value = false
  }
}

async function clearCache() {
  if (clearing.value) return
  clearing.value = true
  try {
    invalidateSessionRequests()
    // 复用 reset 作废各业务的在途请求，仅恢复本次承诺保留的课表上下文。
    const academic = useAcademicStore()
    const { terms, currentTerm, schedule } = academic
    academic.reset()
    Object.assign(academic, { terms, currentTerm, schedule })
    const tasks = {
      公开内容: clearPublicCaches(),
      个人缓存: clearPersonalCaches({ keepSnapshot: true }),
      附件: clearAuthDownloads(),
      图片: clearPublicDownloads()
    }
    const results = await Promise.allSettled(Object.values(tasks))
    const failed = Object.keys(tasks).filter((_, i) => {
      const result = results[i]
      return result.status === 'rejected' || result.value === false
    })
    await refreshStorage()
    showToast(failed.length ? `部分缓存未清除：${failed.join('、')}，请重试` : '已清除本地缓存')
  } catch (error) {
    showToast('清除缓存失败，请重试')
  } finally {
    clearing.value = false
  }
}

function showAbout() {
  router.push('/about')
}

async function checkUpdate() {
  const status = await update.checkNow()
  const messages = {
    latest: '已是最新版本',
    empty: '发布仓库暂未发布版本',
    error: update.error || '检查更新失败',
    busy: '正在检查，请稍候'
  }
  if (status === 'update') return
  showToast(messages[status] || '')
}

onMounted(async () => {
  refreshStorage()
  await update.loadVersion()
})
</script>

<style scoped>
.theme-row {
  display: flex;
  gap: 8px;
}

.theme-btn {
  flex: 1;
  min-height: var(--control-h);
  padding: 10px 6px;
  border-radius: 10px;
  line-height: 1.35;
  background: var(--card-muted);
  box-shadow: inset 0 0 0 1px var(--hairline);
  color: var(--text-secondary);
  font-size: var(--font-body-sm-size);
  transition:
    background-color var(--dur-fast) var(--ease-standard),
    color var(--dur-fast) var(--ease-standard);
}

.theme-btn.is-active {
  background: var(--brand-soft);
  box-shadow: inset 0 0 0 1px var(--brand-ring);
  color: var(--brand);
  font-weight: var(--weight-semibold);
}

.skin-block {
  margin-top: 14px;
  padding-top: 14px;
  border-top: 1px solid var(--border);
}

.skin-label {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  margin-bottom: 8px;
  color: var(--text-secondary);
  font-size: 13px;
}

.skin-row {
  display: flex;
  gap: 8px;
}

.skin-label--spaced {
  margin-top: 12px;
}

.skin-row--characters .skin-btn {
  padding: 8px 0;
  font-size: 12px;
}

.skin-btn {
  flex: 1;
  min-height: var(--control-h);
  padding: 9px 6px;
  border-radius: 10px;
  line-height: 1.35;
  background: var(--card-muted);
  box-shadow: inset 0 0 0 1px var(--hairline);
  color: var(--text-secondary);
  font-size: var(--font-caption-size);
  transition:
    background-color var(--dur-fast) var(--ease-standard),
    color var(--dur-fast) var(--ease-standard);
}

.skin-btn.is-active {
  background: var(--brand-soft);
  box-shadow: inset 0 0 0 1px var(--brand-ring);
  color: var(--brand);
  font-weight: var(--weight-semibold);
}

.skin-sound {
  display: flex;
  align-items: center;
  gap: 8px;
  min-height: var(--control-h);
  color: var(--text-secondary);
  font-size: 13px;
}

.skin-sound input {
  width: 18px;
  height: 18px;
  accent-color: var(--brand);
}

/* 说明文字与控件用细线分隔：读作「注解」，而不是长在控件上的正文 */
.skin-note {
  margin-top: 12px;
  padding-top: 12px;
  border-top: 1px solid var(--hairline);
  color: var(--text-tertiary);
  font-size: var(--font-footnote-size);
  line-height: 1.7;
}

.settings {
  padding: 4px 16px;
}

.setting-row {
  width: 100%;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  min-height: 54px;
  padding: 14px 0;
  border-radius: var(--radius-sm);
  border-bottom: 1px solid var(--border);
  color: var(--text-tertiary);
  transition: background-color var(--dur-fast) var(--ease-standard);
}

.setting-row:active {
  background: var(--card-muted);
}

.setting-row:last-child {
  border-bottom: none;
}

.setting-left {
  display: flex;
  align-items: center;
  gap: 10px;
  font-size: 15px;
  color: var(--text);
}

/* 就地执行的破坏性操作：用文字动作代替「>」，避免被误读成跳转 */
.row-action {
  flex: none;
  padding: 4px 8px;
  border-radius: 8px;
  background: var(--danger-soft);
  color: var(--danger);
  font-size: var(--font-footnote-size);
  font-weight: var(--weight-medium);
}

.setting-right {
  flex: none;
  display: inline-flex;
  align-items: center;
  gap: 4px;
}

/* 说明块用「注」的形态：淡底 + 圆角，与设置行的细线节奏分离，
   让用户一眼分清「可操作的行」和「解释文字」 */
.setting-note {
  margin: 8px 0 6px;
  padding: 10px 12px;
  border-radius: var(--radius-sm);
  background: var(--card-muted);
  font-size: var(--font-footnote-size);
  line-height: 1.7;
  color: var(--text-secondary);
}

.setting-right .tiny {
  font-variant-numeric: tabular-nums;
  letter-spacing: 0.02em;
}

.toast {
  position: fixed;
  left: 50%;
  bottom: calc(env(safe-area-inset-bottom) + 32px);
  transform: translateX(-50%);
  background: rgba(20, 22, 26, 0.9);
  color: #fff;
  font-size: var(--font-caption-size);
  padding: 9px 16px;
  border-radius: var(--radius-full);
  z-index: var(--z-toast);
}

.fade-enter-active,
.fade-leave-active {
  transition: opacity var(--dur-base) var(--ease-standard);
}

.fade-enter-from,
.fade-leave-to {
  opacity: 0;
}
</style>
