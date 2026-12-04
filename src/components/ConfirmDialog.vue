<template>
  <div
    class="mask"
    role="dialog"
    aria-modal="true"
    aria-labelledby="confirm-dialog-title"
    @click.self="$emit('cancel')"
  >
    <div class="dialog modal-card">
      <h2 id="confirm-dialog-title" class="dialog-title">{{ title }}</h2>
      <p class="dialog-text">{{ message }}</p>
      <button class="primary" :class="{ danger }" type="button" @click="$emit('confirm')">
        {{ confirmText }}
      </button>
      <button class="ghost" type="button" @click="$emit('cancel')">{{ cancelText }}</button>
    </div>
  </div>
</template>

<script setup>
defineProps({
  title: { type: String, required: true },
  message: { type: String, required: true },
  confirmText: { type: String, default: '确认' },
  cancelText: { type: String, default: '取消' },
  danger: { type: Boolean, default: false }
})

defineEmits(['confirm', 'cancel'])
</script>

<style scoped>
.mask {
  position: fixed;
  inset: 0;
  z-index: var(--z-confirm);
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 24px;
  background: rgba(10, 12, 16, 0.42);
}

.dialog {
  width: 100%;
  max-width: 420px;
  padding: 20px 18px 14px;
  border-radius: var(--radius-lg);
  background: var(--card);
  box-shadow: var(--shadow-3);
}

.dialog-title {
  font-size: var(--font-h2-size);
  line-height: var(--font-h2-line);
  font-weight: var(--weight-semibold);
  text-align: center;
}

.dialog-text {
  margin: 12px 0 18px;
  font-size: var(--font-caption-size);
  line-height: 1.7;
  color: var(--text-secondary);
  text-align: justify;
}

.primary {
  width: 100%;
  min-height: 48px;
  padding: 12px;
  border-radius: var(--radius);
  background: var(--brand);
  color: #fff;
  font-size: var(--font-h3-size);
  font-weight: var(--weight-semibold);
}

.primary.danger {
  background: var(--danger-fill);
}

.ghost {
  width: 100%;
  min-height: 44px;
  margin-top: 6px;
  padding: 9px;
  font-size: var(--font-caption-size);
  color: var(--text-tertiary);
}
</style>
