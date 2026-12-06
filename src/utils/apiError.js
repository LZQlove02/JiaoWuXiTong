/**
 * 业务错误：在 Error 上挂载分类标记，让上层能区分「会话失效 / 网络故障 / 解析失败 / 权限不足」。
 * 这些标记驱动了整个会话状态机（是否清本地数据、是否保留缓存重试、是否只提示），
 * 因此统一在这里声明类型，避免各处 `error.xxx = true` 落到未声明属性上。
 *
 * @typedef {Error & {
 *   sessionExpired?: boolean,
 *   network?: boolean,
 *   parseError?: boolean,
 *   forbidden?: boolean,
 *   status?: number
 * }} ApiError
 */

/**
 * 构造带标记的业务错误。
 * @param {string} message 给用户看的错误文案
 * @param {Omit<ApiError, keyof Error>} [flags] 分类标记
 * @returns {ApiError}
 */
export function apiError(message, flags = {}) {
  const error = /** @type {ApiError} */ (new Error(message))
  Object.assign(error, flags)
  return error
}
