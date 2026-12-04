import { createApp } from 'vue'
import { createPinia } from 'pinia'
import App from './App.vue'
import router from './router'
import { useAuthStore } from './stores/auth'
import { isDisclaimerAccepted } from './utils/disclaimer'
import { isPrivacyAccepted } from './utils/privacy'
import { installJsErrorHandlers } from './utils/jsErrorLog'
import { pruneLocalData } from './utils/retention'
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
  // 先清理超期缓存，避免恢复会话时读到超过 30 天的旧快照
  pruneLocalData()
  auth.bootstrap()
}
app.use(router)
// 在挂载前注册，保证首屏渲染异常也能进入本地诊断
installJsErrorHandlers(app)
app.mount('#app')
