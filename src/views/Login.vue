<template>
  <div class="login-page">
    <div class="brand">
      <img class="logo" src="../assets/app-icon.png" alt="教务助手" />
      <h1 class="brand-title">教务助手</h1>
      <p class="brand-sub">非官方 · 统一认证登录</p>
    </div>

    <section class="card login-card">
      <button class="sso" type="button" :disabled="auth.loading" @click="ssoLogin">
        {{ auth.loading ? '正在打开统一认证…' : '学校统一认证登录' }}
      </button>
      <p class="hint">登录后可查看实时课表。</p>
      <button v-if="auth.isLoggedIn" class="ghost" type="button" @click="continueCached">
        暂不登录，继续查看缓存
      </button>
      <p v-if="error" class="error">{{ error }}</p>
    </section>

    <router-link class="feedback-link" to="/feedback">遇到问题？意见反馈</router-link>
    <div class="legal-links">
      <router-link to="/privacy">隐私政策</router-link>
      <span>·</span>
      <router-link to="/licenses">开源许可</router-link>
    </div>
  </div>
</template>

<script setup>
import { ref } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { useAuthStore } from '../stores/auth'
import { safeRedirect } from '../utils/redirect'

const auth = useAuthStore()
const router = useRouter()
const route = useRoute()
const error = ref('')

async function ssoLogin() {
  error.value = ''
  try {
    await auth.loginWithSso()
    router.replace(safeRedirect(route.query.redirect))
  } catch (err) {
    error.value = err.message || '统一认证登录失败'
  }
}

// 票据过期后从顶部横幅进来重新登录：账号与缓存都还在，允许放弃并回去继续浏览
function continueCached() {
  router.replace('/')
}
</script>

<style scoped>
.login-page {
  min-height: 100%;
  padding: calc(env(safe-area-inset-top) + 48px) 24px calc(env(safe-area-inset-bottom) + 24px);
  background: radial-gradient(120% 52% at 50% 0%, var(--brand-soft), transparent 62%), var(--bg);
}

.brand {
  text-align: center;
  margin-bottom: 28px;
  animation: login-brand-in var(--dur-slow) var(--ease-enter) both;
}

.logo {
  width: 64px;
  height: 64px;
  margin: 0 auto 14px;
  border-radius: 18px;
  display: block;
  box-shadow: var(--shadow-2);
}

.brand-title {
  font-size: 24px;
  font-weight: var(--weight-semibold);
  letter-spacing: 1px;
}

.brand-sub {
  margin-top: 6px;
  font-size: var(--font-caption-size);
  line-height: var(--font-caption-line);
  color: var(--text-secondary);
}

.login-card {
  padding: 20px;
  animation: login-card-in var(--dur-slow) var(--ease-enter) 40ms both;
}

.feedback-link {
  display: block;
  margin-top: 20px;
  text-align: center;
  font-size: var(--font-caption-size);
  color: var(--text-tertiary);
}

.legal-links {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 6px;
  margin-top: 10px;
  font-size: var(--font-footnote-size);
  color: var(--text-tertiary);
}

.legal-links a {
  color: var(--text-tertiary);
}

.sso {
  width: 100%;
  min-height: 48px;
  border-radius: var(--radius);
  background: var(--brand);
  color: #fff;
  font-size: var(--font-h3-size);
  font-weight: var(--weight-semibold);
  box-shadow: 0 6px 16px var(--brand-ring);
}

.sso:disabled {
  opacity: 0.6;
}

.ghost {
  display: block;
  width: 100%;
  min-height: 44px;
  margin-top: 12px;
  padding: 10px;
  border: 0;
  border-radius: var(--radius);
  background: transparent;
  color: var(--brand);
  font-size: var(--font-body-sm-size);
  font-weight: var(--weight-medium);
}

.hint {
  margin-top: 16px;
  font-size: var(--font-footnote-size);
  line-height: 1.6;
  color: var(--text-tertiary);
  text-align: center;
}

.error {
  margin-top: 12px;
  color: var(--danger);
  font-size: var(--font-caption-size);
  line-height: var(--font-caption-line);
  text-align: center;
  animation: login-error-in var(--dur-base) var(--ease-standard) both;
}

@keyframes login-brand-in {
  from {
    opacity: 0;
    transform: translate3d(0, 8px, 0);
  }

  to {
    opacity: 1;
    transform: translate3d(0, 0, 0);
  }
}

@keyframes login-card-in {
  from {
    opacity: 0;
    transform: translate3d(0, 10px, 0);
  }

  to {
    opacity: 1;
    transform: translate3d(0, 0, 0);
  }
}

@keyframes login-error-in {
  0%,
  100% {
    opacity: 1;
    transform: translateX(0);
  }

  25% {
    opacity: 0.7;
    transform: translateX(-3px);
  }

  75% {
    opacity: 0.85;
    transform: translateX(3px);
  }
}
</style>
