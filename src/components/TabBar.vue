<template>
  <nav class="tab-bar">
    <router-link
      v-for="item in items"
      :key="item.path"
      :to="item.path"
      class="tab-item"
      active-class="is-active"
      @click="onTabClick(item)"
    >
      <span class="tab-icon" v-html="isSenren ? senrenIcons[item.key] : item.icon"></span>
      <span class="tab-label">{{ item.label }}</span>
      <span v-if="item.path === '/schedule' && changes.badgeText > 0" class="tab-badge">{{
        badgeText
      }}</span>
    </router-link>
  </nav>
</template>

<script setup>
import { computed } from 'vue'
import { useChangesStore } from '../stores/changes'
import { useUiStore } from '../stores/ui'
import { playTabVoice } from '../senren/audio'
import { unreadBadgeText } from '../utils/changeLabels'

const changes = useChangesStore()
const ui = useUiStore()
const isSenren = computed(() => ui.effectiveSkin === 'senren')
const badgeText = computed(() => unreadBadgeText(changes.badgeText))

const items = [
  {
    key: 'home',
    path: '/',
    label: '首页',
    icon: '<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M3 10.5 12 3l9 7.5"/><path d="M5 9.5V21h14V9.5"/></svg>'
  },
  {
    key: 'schedule',
    path: '/schedule',
    label: '课表',
    icon: '<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="4.5" width="18" height="16" rx="2"/><path d="M3 9.5h18M8 3v3M16 3v3"/></svg>'
  },
  {
    key: 'grades',
    path: '/grades',
    label: '成绩',
    icon: '<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M4 20V10M10 20V4M16 20v-7M22 20H2"/></svg>'
  },
  {
    key: 'profile',
    path: '/profile',
    label: '我的',
    icon: '<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="8" r="4"/><path d="M4 21c1.6-3.6 4.5-5.5 8-5.5s6.4 1.9 8 5.5"/></svg>'
  }
]

const senrenIcons = {
  home: '<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M3 5h18M6 9h12M8 5v15M16 5v15"/></svg>',
  schedule:
    '<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M12 20L4 8a10 10 0 0 1 16 0z"/><path d="M12 20L8 9M12 20l4-11M12 20V8"/><circle cx="12" cy="20" r="1.2" fill="currentColor" stroke="none"/></svg>',
  grades:
    '<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M5 8l7-4 7 4v9l-7 4-7-4z"/><path d="M12 4V1"/><path d="M9 12h6M9 15h4"/><circle cx="15.5" cy="15.5" r="1.5" fill="currentColor" stroke="none"/></svg>',
  profile:
    '<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M5 9l2-4 3 3h4l3-3 2 4v5a6 6 0 0 1-12 0z"/><circle cx="9" cy="12" r=".8" fill="currentColor" stroke="none"/><circle cx="15" cy="12" r=".8" fill="currentColor" stroke="none"/><path d="M10 16c1 1 3 1 4 0"/></svg>'
}

function onTabClick(item) {
  if (isSenren.value) playTabVoice(item.key)
}
</script>

<style scoped>
.tab-bar {
  position: absolute;
  left: 0;
  right: 0;
  bottom: 0;
  z-index: var(--z-tab);
  flex: none;
  width: 100%;
  display: flex;
  height: calc(var(--tab-height) + env(safe-area-inset-bottom));
  padding-bottom: env(safe-area-inset-bottom);
  background: var(--card);
  border-top: 1px solid var(--border);
}

.tab-item {
  position: relative;
  flex: 1;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 1px;
  color: var(--text-tertiary);
  font-size: var(--font-micro-size);
  transition: color var(--dur-fast) var(--ease-standard);
}

.tab-badge {
  position: absolute;
  top: 2px;
  left: 50%;
  transform: translateX(8px);
  min-width: 16px;
  height: 16px;
  padding: 0 4px;
  border-radius: 8px;
  background: var(--danger-fill);
  color: #fff;
  font-size: 10px;
  line-height: 16px;
  text-align: center;
  font-weight: 600;
  animation: tab-badge-in var(--dur-base) var(--ease-pop) both;
}

.tab-item.is-active {
  color: var(--brand);
}

.tab-icon {
  display: grid;
  place-items: center;
  width: 30px;
  height: 30px;
  border-radius: 9px;
  transition:
    background var(--dur-fast) var(--ease-standard),
    color var(--dur-fast) var(--ease-standard),
    transform var(--dur-base) var(--ease-pop);
}

.tab-item.is-active .tab-icon {
  background: var(--brand-soft);
  transform: translateY(-1px);
}

.tab-item:active .tab-icon {
  transform: scale(0.9);
}

@keyframes tab-badge-in {
  from {
    opacity: 0;
    transform: translateX(8px) scale(0.7);
  }

  to {
    opacity: 1;
    transform: translateX(8px) scale(1);
  }
}

[data-skin='senren'] .tab-bar {
  position: relative;
  overflow: hidden;
  background: var(--card);
  border-top-color: var(--senren-gold-line);
}

[data-skin='senren'] .tab-bar::before {
  content: '';
  position: absolute;
  inset: 0;
  background-image:
    radial-gradient(
      circle at 100% 150%,
      transparent 24%,
      var(--senren-pattern) 25%,
      var(--senren-pattern) 28%,
      transparent 29%,
      transparent 36%,
      var(--senren-pattern) 37%,
      var(--senren-pattern) 40%,
      transparent 41%
    ),
    radial-gradient(
      circle at 0 150%,
      transparent 24%,
      var(--senren-pattern) 25%,
      var(--senren-pattern) 28%,
      transparent 29%,
      transparent 36%,
      var(--senren-pattern) 37%,
      var(--senren-pattern) 40%,
      transparent 41%
    );
  background-size: 22px 11px;
  background-position:
    0 0,
    11px 5.5px;
  opacity: 0.35;
  pointer-events: none;
}

[data-skin='senren'] .tab-item {
  z-index: 1;
}

[data-skin='senren'] .tab-icon {
  align-items: center;
  justify-content: center;
  width: 30px;
  height: 30px;
  border-radius: 50%;
}

[data-skin='senren'] .tab-item.is-active .tab-icon {
  background: linear-gradient(135deg, #c04a38, var(--brand));
  color: #fff8ec;
  box-shadow:
    0 0 0 1px var(--senren-gold-line),
    0 4px 9px rgba(166, 58, 46, 0.26);
  animation: senren-seal-pop 0.32s cubic-bezier(0.34, 1.56, 0.64, 1);
}

[data-skin='senren'] .tab-badge {
  box-shadow: 0 0 0 1px var(--senren-gold-line);
}

@keyframes senren-seal-pop {
  0% {
    transform: scale(0.82);
  }
  60% {
    transform: scale(1.06);
  }
  100% {
    transform: scale(1);
  }
}

@media (prefers-reduced-motion: reduce) {
  [data-skin='senren'] .tab-item.is-active .tab-icon {
    animation: none;
  }
}

@media (min-width: 768px) {
  .tab-bar {
    max-width: 760px;
    margin: 0 auto;
    border-radius: 16px 16px 0 0;
  }
}
</style>
