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
  padding: 28px 0 28px;
}

.logo {
  width: 76px;
  height: 76px;
  margin: 0 auto 14px;
  border-radius: 20px;
  border: 1px solid var(--hairline);
  box-shadow: var(--shadow-2);
  display: block;
}

.app-name {
  font-size: 22px;
  line-height: 30px;
  font-weight: var(--weight-semibold);
  letter-spacing: 0.5px;
}

/* 版本号做成胶囊标签：既是一枚可点的彩蛋开关，也不像正文小字 */
.app-version {
  min-height: 40px;
  margin-top: 8px;
  padding: 7px 14px;
  border: 0;
  border-radius: var(--radius-full);
  background: var(--card-muted);
  box-shadow: inset 0 0 0 1px var(--hairline);
  font: inherit;
  font-size: var(--font-caption-size);
  color: var(--text-secondary);
  font-variant-numeric: tabular-nums;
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
  margin-top: 10px;
  font-size: var(--font-caption-size);
  line-height: var(--font-caption-line);
  color: var(--text-tertiary);
  letter-spacing: 0.02em;
}
</style>
