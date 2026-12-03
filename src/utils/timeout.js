// 有界等待：给不可控的原生请求加一个上限，避免 UI 永远停在加载态。
// 只影响「等多久」，不取消底层请求；超时后底层结果仍会照常写回缓存。
export function withTimeout(promise, ms, fallback) {
  let timer = null
  const timeout = new Promise((resolve) => {
    timer = setTimeout(() => {
      resolve(typeof fallback === 'function' ? fallback() : fallback)
    }, ms)
  })
  return Promise.race([promise, timeout]).finally(() => {
    if (timer) clearTimeout(timer)
  })
}
