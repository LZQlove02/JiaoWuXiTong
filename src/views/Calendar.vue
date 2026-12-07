<template>
  <div class="page page--plain">
    <BackBar title="校历" />

    <p v-if="offline" class="cache-tip">
      网络不可用，显示 {{ updatedLabel }} 的缓存{{ expired ? '，缓存已过期' : ''
      }}<template v-if="!localAvailable">（图片需联网查看）</template>
    </p>

    <LoadState
      :loading="loading && !calendar"
      :error="error"
      loading-text="正在加载校历…"
      @retry="load"
    />

    <section v-if="calendar && !error" class="card">
      <div class="img-box" @click="openViewer">
        <img
          v-if="imageSrc"
          :src="imageSrc"
          alt="校历"
          @load="imageError = false"
          @error="imageError = true"
        />
        <p v-if="imageError" class="img-error">图片加载失败，请联网后重试</p>
        <span v-if="imageSrc && !imageError" class="zoom-hint">
          <AppIcon name="expand" />放大查看
        </span>
      </div>

      <p class="tiny center">点击图片可放大查看</p>
      <p class="tiny center">更新于 {{ updatedLabel }}</p>
    </section>

    <div v-if="viewer && calendar" class="viewer" @click.self="viewer = false">
      <div class="viewer-bar">
        <button class="viewer-btn" @click="viewer = false">关闭</button>
        <button class="viewer-btn" @click="zoom = !zoom">
          {{ zoom ? '缩小' : '放大' }}
        </button>
      </div>
      <div class="viewer-scroll">
        <img :src="imageSrc" alt="校历" :class="{ zoomed: zoom }" />
      </div>
    </div>
  </div>
</template>

<script setup>
import { onMounted, onUnmounted, ref, watch } from 'vue'
import { Capacitor } from '@capacitor/core'
import { usePublicCalendar } from '../composables/usePublicContent'
import { fileExists } from '../api/nativeHttp'
import { useUiStore } from '../stores/ui'
import AppIcon from '../components/AppIcon.vue'
import BackBar from '../components/BackBar.vue'
import LoadState from '../components/LoadState.vue'

const ui = useUiStore()
const { calendar, loading, error, offline, expired, updatedLabel, hydrate, load } =
  usePublicCalendar()

const viewer = ref(false)
const zoom = ref(false)
const imageError = ref(false)
const imageSrc = ref('')
const localAvailable = ref(false)

async function resolveImage() {
  const item = calendar.value
  imageError.value = false
  localAvailable.value = false
  if (!item) {
    imageSrc.value = ''
    return
  }
  if (item.localPath && Capacitor.isNativePlatform()) {
    try {
      const result = await fileExists(item.localPath)
      if (result.exists) {
        localAvailable.value = true
        imageSrc.value = `${Capacitor.convertFileSrc(item.localPath)}?v=${item.cachedAt || ''}`
        return
      }
    } catch (error) {
      // 本地文件不可用时退回远程地址
    }
  }
  imageSrc.value = item.imageUrl
}

watch(calendar, resolveImage, { immediate: true })

watch(viewer, (open) => {
  if (open) {
    ui.setOverlayCloser(() => {
      viewer.value = false
    })
  } else {
    ui.clearOverlayCloser()
  }
})

onUnmounted(() => ui.clearOverlayCloser())

function openViewer() {
  if (imageError.value) return
  viewer.value = true
  zoom.value = false
}

onMounted(() => {
  hydrate()
  load()
})
</script>

<style scoped>
.img-box {
  position: relative;
  border-radius: var(--radius);
  overflow: hidden;
  background: var(--card-muted);
  transition: transform var(--dur-fast) var(--ease-standard);
}

.img-box:active {
  transform: scale(0.995);
}

/* 缩略图上的「放大查看」角标：让「这张图可以点开」在点之前就成立 */
.zoom-hint {
  position: absolute;
  right: 10px;
  bottom: 10px;
  display: inline-flex;
  align-items: center;
  gap: 4px;
  padding: 4px 10px;
  border-radius: var(--radius-full);
  background: rgba(10, 12, 16, 0.58);
  color: #fff;
  font-size: var(--font-micro-size);
  line-height: 1.5;
  pointer-events: none;
}

.img-box img {
  display: block;
  width: 100%;
  height: auto;
}

.img-error {
  position: absolute;
  inset: 0;
  display: flex;
  align-items: center;
  justify-content: center;
  font-size: 13px;
  color: var(--text-secondary);
  background: var(--card-muted);
}

.center {
  text-align: center;
  margin-top: 8px;
}

.viewer {
  position: fixed;
  inset: 0;
  z-index: var(--z-sheet);
  /* 必须完全不透明：只读态下顶部横幅的「重新登录」正好在关闭按钮同一位置，
     半透明背景会让两层文字叠在一起 */
  background: #000;
  display: flex;
  flex-direction: column;
  animation: viewer-in var(--dur-base) var(--ease-standard) both;
}

@keyframes viewer-in {
  from {
    opacity: 0;
  }

  to {
    opacity: 1;
  }
}

.viewer-bar {
  flex: none;
  display: flex;
  justify-content: space-between;
  padding: calc(env(safe-area-inset-top) + 10px) 16px 10px;
}

.viewer-btn {
  min-height: 44px;
  padding: 8px 16px;
  border-radius: var(--radius-full);
  background: rgba(255, 255, 255, 0.14);
  color: #fff;
  font-size: var(--font-body-sm-size);
}

.viewer-scroll {
  flex: 1;
  overflow: auto;
  -webkit-overflow-scrolling: touch;
  padding: 0 8px calc(env(safe-area-inset-bottom) + 12px);
}

.viewer-scroll img {
  display: block;
  width: 100%;
  height: auto;
}

.viewer-scroll img.zoomed {
  width: 200%;
  max-width: none;
}
</style>
