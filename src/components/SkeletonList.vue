<template>
  <div class="skeleton" :class="`skeleton--${variant}`" role="status" aria-live="polite">
    <span class="sr-only">{{ label }}</span>
    <div v-for="n in rows" :key="n" class="skeleton-row" aria-hidden="true">
      <span class="skeleton-line skeleton-line--title"></span>
      <span class="skeleton-line skeleton-line--sub"></span>
    </div>
  </div>
</template>

<script setup>
defineProps({
  rows: { type: Number, default: 3 },
  // list：列表行；block：更矮的说明块
  variant: { type: String, default: 'list' },
  label: { type: String, default: '正在加载…' }
})
</script>

<style scoped>
.skeleton {
  display: flex;
  flex-direction: column;
  gap: 14px;
}

.skeleton-row {
  display: flex;
  flex-direction: column;
  gap: 7px;
}

.skeleton-line {
  display: block;
  height: 10px;
  border-radius: 5px;
  background: var(--card-muted);
  animation: skeleton-pulse 1.35s ease-in-out infinite;
}

.skeleton-line--title {
  width: 46%;
}

.skeleton-line--sub {
  width: 72%;
  height: 9px;
  opacity: 0.8;
}

.skeleton--block .skeleton-line--title {
  width: 30%;
}

.skeleton--block .skeleton-line--sub {
  width: 88%;
}

.sr-only {
  position: absolute;
  width: 1px;
  height: 1px;
  padding: 0;
  margin: -1px;
  overflow: hidden;
  clip: rect(0, 0, 0, 0);
  white-space: nowrap;
  border: 0;
}

@keyframes skeleton-pulse {
  0%,
  100% {
    opacity: 0.55;
  }

  50% {
    opacity: 1;
  }
}
</style>
