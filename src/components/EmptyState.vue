<template>
  <div class="empty" :class="{ 'empty--compact': compact }">
    <AppIcon :name="icon" />
    <p class="empty-title">{{ title }}</p>
    <p v-if="description" class="empty-desc">{{ description }}</p>
    <button v-if="actionLabel" class="empty-action" type="button" @click="$emit('action')">
      {{ actionLabel }}
    </button>
  </div>
</template>

<script setup>
import AppIcon from './AppIcon.vue'

defineProps({
  icon: { type: String, default: 'info' },
  title: { type: String, default: '暂无数据' },
  description: { type: String, default: '' },
  actionLabel: { type: String, default: '' },
  /* 首页首屏等「空态只占一条卡位」的场景用紧凑版，避免空态吃掉首屏 */
  compact: { type: Boolean, default: false }
})

defineEmits(['action'])
</script>

<style scoped>
.empty {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: var(--space-2);
  padding: var(--space-12) var(--space-4);
  color: var(--text-tertiary);
  animation: empty-in var(--dur-slow) var(--ease-enter) both;
}

.empty-title {
  font-size: var(--font-h3-size);
  line-height: var(--font-h3-line);
  font-weight: var(--weight-medium);
  color: var(--text-secondary);
}

.empty-desc {
  max-width: 280px;
  font-size: var(--font-footnote-size);
  line-height: 1.7;
  text-align: center;
}

/* 紧凑空态：卡片内留白收到 28px，图标略缩小，整体高度约 132px */
.empty--compact {
  gap: var(--space-1);
  padding: 28px var(--space-4);
}

.empty--compact :deep(.icon) {
  transform: scale(0.86);
}

.empty--compact .empty-desc {
  line-height: 1.6;
}

.empty-action {
  min-height: 40px;
  margin-top: 10px;
  padding: 8px 18px;
  border-radius: var(--radius-full);
  background: var(--brand-soft);
  color: var(--brand);
  font-size: var(--font-caption-size);
  font-weight: var(--weight-semibold);
}

@keyframes empty-in {
  from {
    opacity: 0;
    transform: translate3d(0, 6px, 0);
  }

  to {
    opacity: 1;
    transform: translate3d(0, 0, 0);
  }
}
</style>
