<template>
  <div class="page page--tab">
    <section class="card user-card">
      <div class="avatar">{{ avatarText }}</div>
      <div class="user-main">
        <p class="user-name">{{ auth.user?.name }}</p>
        <p class="user-meta">{{ auth.user?.id }}</p>
        <p v-if="auth.user?.className" class="user-class">{{ auth.user.className }}</p>
        <p v-for="(line, index) in extraMeta" :key="index" class="user-meta">{{ line }}</p>
      </div>
    </section>

    <section class="card settings entry-card stagger">
      <router-link class="setting-row" to="/settings/reminders">
        <span class="setting-left">
          <span class="setting-icon"><AppIcon name="notice" /></span>
          <span class="setting-text">
            <span class="setting-title">提醒与通知</span>
            <span class="tiny">课表变更、成绩、通知与检查时间</span>
          </span>
        </span>
        <AppIcon name="chevron-right" />
      </router-link>
      <router-link class="setting-row" to="/settings/account">
        <span class="setting-left">
          <span class="setting-icon"><AppIcon name="device" /></span>
          <span class="setting-text">
            <span class="setting-title">账号与设备</span>
            <span class="tiny">登录会话与桌面组件</span>
          </span>
        </span>
        <AppIcon name="chevron-right" />
      </router-link>
      <router-link class="setting-row" to="/settings/app">
        <span class="setting-left">
          <span class="setting-icon"><AppIcon name="settings" /></span>
          <span class="setting-text">
            <span class="setting-title">应用与隐私</span>
            <span class="tiny">外观、隐私数据与通用帮助</span>
          </span>
        </span>
        <AppIcon name="chevron-right" />
      </router-link>
    </section>

    <button class="logout" @click="onLogout">
      <AppIcon name="logout" />
      退出登录
    </button>

    <p class="tiny footer">数据来源：柳州职业技术大学教务系统</p>

    <transition name="modal">
      <ConfirmDialog
        v-if="confirmOpen"
        title="退出登录"
        message="退出登录会清除本机会话、课表缓存与变更记录，确定退出吗？"
        confirm-text="退出并清除"
        danger
        @confirm="doLogout"
        @cancel="confirmOpen = false"
      />
    </transition>
  </div>
</template>

<script setup>
import { computed, ref } from 'vue'
import { useRouter } from 'vue-router'
import { useAuthStore } from '../stores/auth'
import AppIcon from '../components/AppIcon.vue'
import ConfirmDialog from '../components/ConfirmDialog.vue'

const auth = useAuthStore()
const router = useRouter()
const confirmOpen = ref(false)

const avatarText = computed(() => (auth.user?.name || '我').slice(-1))

// 专业/学院经常已经包含在班级名里（如「2025计算机应用技术2班」），
// 重复展示只会让信息块变成三行同款小字；这里只补充班级名里没有的字段。
const extraMeta = computed(() => {
  const className = auth.user?.className || ''
  return [auth.user?.major, auth.user?.college].filter(
    (value) => value && !className.includes(value)
  )
})

function onLogout() {
  confirmOpen.value = true
}

async function doLogout() {
  confirmOpen.value = false
  if (!(await auth.logout())) window.alert('已退出，但部分本机数据未能清除，请在设置中重试。')
  router.replace('/login')
}
</script>

<style scoped>
/* 页面没有标题了，名片直接置顶，间距交给 .page 的安全区内边距 */
.user-card {
  display: flex;
  align-items: center;
  gap: 14px;
}

.avatar {
  width: 60px;
  height: 60px;
  border-radius: 50%;
  background: var(--brand-soft);
  color: var(--brand);
  font-size: 24px;
  font-weight: 600;
  display: flex;
  align-items: center;
  justify-content: center;
  box-shadow: inset 0 0 0 1px var(--brand-ring);
}

.user-main {
  flex: 1;
  min-width: 0;
}

.user-name {
  font-size: 19px;
  line-height: 26px;
  font-weight: 600;
  margin-bottom: 4px;
}

/* 学号独立一行：等宽数字 + 字距，避免和班级名挤在一起换行断在词中间 */
.user-meta {
  font-size: var(--font-footnote-size);
  line-height: var(--font-footnote-line);
  color: var(--text-tertiary);
  font-variant-numeric: tabular-nums;
  letter-spacing: 0.02em;
}

.user-class {
  margin-top: 2px;
  font-size: var(--font-caption-size);
  line-height: 1.5;
  color: var(--text-secondary);
}

/* 设置入口单独一张卡，与用户卡留出层级间距 */
.entry-card {
  margin-top: 16px;
}

.settings {
  padding: 4px 16px;
}

.setting-row {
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
  flex: 1;
  min-width: 0;
  display: flex;
  align-items: center;
  gap: 12px;
}

.setting-icon {
  flex: none;
  width: 34px;
  height: 34px;
  display: flex;
  align-items: center;
  justify-content: center;
  border-radius: 10px;
  background: var(--brand-soft);
  color: var(--brand);
}

.setting-text {
  display: flex;
  flex-direction: column;
  gap: 2px;
  min-width: 0;
  color: var(--text);
}

.setting-title {
  font-size: 15px;
}

.logout {
  width: 100%;
  min-height: 48px;
  margin-top: 20px;
  border-radius: var(--radius);
  background: var(--card);
  color: var(--danger);
  font-size: var(--font-h3-size);
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 8px;
}

/* 页面撑满一屏，数据来源用 margin-top:auto 顶到最底部（TabBar 之上） */
.page {
  display: flex;
  flex-direction: column;
}

.footer {
  margin-top: auto;
  padding-top: 20px;
  text-align: center;
}
</style>
