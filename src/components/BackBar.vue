<template>
  <header class="back-bar">
    <button class="back-btn" aria-label="返回" @click="goBack">
      <AppIcon name="arrow-left" />
    </button>
    <h1 class="bar-title">{{ title }}</h1>
  </header>
</template>

<script setup>
import { useRouter } from 'vue-router'
import AppIcon from './AppIcon.vue'

defineProps({
  title: { type: String, required: true }
})

const router = useRouter()

function goBack() {
  if (window.history.length > 1) router.back()
  else router.replace('/')
}
</script>

<style scoped>
/* 吸顶导航：长列表（如 34 条消息、20 条通知）滚下去后仍能返回，
   不再需要滑回顶部找返回键。底色用页面底色，滚动内容从它下方通过。 */
.back-bar {
  position: sticky;
  top: 0;
  z-index: 5;
  display: flex;
  align-items: center;
  height: 48px;
  margin: 0 -16px 8px;
  padding: 0 4px;
  background: var(--bg);
  box-shadow: 0 1px 0 var(--hairline);
}

.back-bar::after {
  content: '';
  width: 44px;
  flex: none;
}

.back-btn {
  width: 44px;
  height: 44px;
  display: flex;
  align-items: center;
  justify-content: center;
  border-radius: 10px;
  color: var(--text);
}

.back-btn:active {
  background: var(--card-muted);
}

.bar-title {
  flex: 1;
  text-align: center;
  font-size: var(--font-h2-size);
  line-height: var(--font-h2-line);
  font-weight: var(--weight-semibold);
}
</style>
