import { defineConfig } from 'vite'
import vue from '@vitejs/plugin-vue'

export default defineConfig({
  plugins: [vue()],
  server: {
    host: true
  },
  test: {
    environment: 'happy-dom',
    // Windows 下多进程并行加载模块偶发写临时目录 EPERM，导致某个测试文件被静默丢弃
    // （表现为「用例数忽多忽少」）。串行执行换来稳定的用例计数，代价是十几秒。
    fileParallelism: false
  }
})
