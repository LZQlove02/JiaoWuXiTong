<template>
  <div class="page page--plain">
    <BackBar title="关于" />

    <div class="brand">
      <img class="logo" src="../assets/app-icon.png" alt="教务助手" />
      <h1 class="app-name">教务助手</h1>
      <button class="app-version" type="button" @click="onVersionTap">{{ versionText }}</button>
      <p class="app-sub">教务助手（非官方） · 只读客户端</p>
    </div>

    <transition name="fade">
      <div v-if="toast" class="toast">{{ toast }}</div>
    </transition>
  </div>
</template>

<script setup>
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import BackBar from '../components/BackBar.vue'
import { useUpdateStore } from '../stores/update'
import { useUiStore } from '../stores/ui'

const update = useUpdateStore()
const ui = useUiStore()

const versionText = computed(() =>
  update.currentVersion ? `v${update.currentVersion}` : '版本读取中…'
)

const toast = ref('')
const tapCount = ref(0)
let tapTimer = null
let toastTimer = null

function showToast(message) {
  toast.value = message
  if (toastTimer) clearTimeout(toastTimer)
  toastTimer = setTimeout(() => {
    toast.value = ''
  }, 2600)
}

function onVersionTap() {
  tapCount.value += 1
  if (tapTimer) clearTimeout(tapTimer)
  tapTimer = setTimeout(() => {
    tapCount.value = 0
  }, 1500)

  if (tapCount.value < 7) return
  tapCount.value = 0
  if (ui.senrenUnlocked) {
    ui.disableSenren()
    showToast('彩蛋已隐藏，可再次连点 7 次重新解锁')
    return
  }
  ui.unlockSenren()
  showToast('你发现了「千恋万花」彩蛋主题，可在「应用与隐私 → 外观」中开启')
}

onMounted(async () => {
  await update.loadVersion()
})

onBeforeUnmount(() => {
  if (tapTimer) clearTimeout(tapTimer)
  if (toastTimer) clearTimeout(toastTimer)
})
</script>

<style scoped>
.brand {
  text-align: center;
  padding: 18px 0 24px;
}

.logo {
  width: 72px;
  height: 72px;
  margin: 0 auto 12px;
  border-radius: 20px;
  display: block;
}

.app-name {
  font-size: 20px;
  line-height: 28px;
  font-weight: var(--weight-semibold);
}

.app-version {
  min-height: 40px;
  margin-top: 4px;
  padding: 8px 12px;
  border: 0;
  border-radius: var(--radius-sm);
  background: none;
  font: inherit;
  font-size: var(--font-caption-size);
  color: var(--text-secondary);
  cursor: pointer;
}

.toast {
  position: fixed;
  left: 50%;
  bottom: calc(env(safe-area-inset-bottom) + 32px);
  transform: translateX(-50%);
  width: min(320px, calc(100vw - 48px));
  padding: 10px 16px;
  border-radius: var(--radius);
  background: rgba(20, 22, 26, 0.9);
  color: #fff;
  font-size: var(--font-footnote-size);
  line-height: 1.5;
  text-align: center;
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

.app-sub {
  margin-top: 4px;
  font-size: var(--font-footnote-size);
  line-height: var(--font-footnote-line);
  color: var(--text-tertiary);
}
</style>
