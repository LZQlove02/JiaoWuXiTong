import { createApp } from 'vue'
import { createPinia } from 'pinia'
import App from './App.vue'
import router from './router'
import { useAuthStore } from './stores/auth'
import { isDisclaimerAccepted } from './utils/disclaimer'
import { isPrivacyAccepted } from './utils/privacy'
import { installJsErrorHandlers } from './utils/jsErrorLog'
import { pruneLocalData } from './utils/retention'
import { ensureSecureCache } from './utils/secureCache'
import { applyMotionTier } from './utils/motionTier'
import './styles/theme.css'
import './styles/base.css'
import './styles/senren.css'

// 在挂载前写入动效档位，低端设备直接使用精简动效
applyMotionTier()

const app = createApp(App)
const pinia = createPinia()

app.use(pinia)

const auth = useAuthStore(pinia)

// 会话恢复在后台执行，页面立即挂载；路由守卫会等待恢复结果再决定去向
// 首次使用需先同意免责声明与隐私政策：未同意时门禁页不触碰凭据与网络
if (isDisclaimerAccepted() && isPrivacyAccepted()) {
  // 必须在这里同步启动：bootstrap 会先把 restoring 置 true，路由守卫据此等待恢复结果。
  // 若把它放进 ensureSecureCache().finally()，首次导航时 restoring 还是 false，会被直接判成
  // 「未登录」跳到登录页；原生解密一慢，用户就只能手动再点一次登录（会话其实是好的）。
  // 解密依赖由 restoreSession 内部的 await ensureSecureCache() 保证。
  auth.bootstrap()
  // 清理超期缓存仍要等解密完成，否则会把「还没解出来」当成「数据损坏」全删掉
  ensureSecureCache().finally(() => pruneLocalData())
}
app.use(router)
// 在挂载前注册，保证首屏渲染异常也能进入本地诊断
installJsErrorHandlers(app)
app.mount('#app')
