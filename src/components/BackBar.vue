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
.back-bar {
  display: flex;
  align-items: center;
  height: 48px;
  margin: 0 -16px 8px;
  padding: 0 4px;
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
