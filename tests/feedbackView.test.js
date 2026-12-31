import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { createApp, nextTick } from 'vue'
import { createPinia } from 'pinia'
import { routerKey } from 'vue-router'
import * as bridge from '../src/native/supportBridge'
import { BODY_LIMIT, FEEDBACK_EMAIL } from '../src/utils/feedback'
import Feedback from '../src/views/Feedback.vue'

const description = '描'.repeat(2000)
const contact = 'test@example.invalid'
let app
let root

beforeEach(() => {
  vi.spyOn(bridge, 'getDeviceInfo').mockResolvedValue({ model: '示例设备' })
  vi.spyOn(bridge, 'getLastCrash').mockResolvedValue({
    found: true,
    summary: '崩溃' + '录'.repeat(4200)
  })
  vi.spyOn(bridge, 'composeFeedback').mockResolvedValue()
  vi.spyOn(bridge, 'copyText').mockResolvedValue()
  root = document.createElement('div')
  app = createApp(Feedback).use(createPinia()).provide(routerKey, {})
  app.mount(root)
  for (const [selector, value] of [
    ['#feedback-desc', description],
    ['#feedback-contact', contact]
  ]) {
    const field = root.querySelector(selector)
    field.value = value
    field.dispatchEvent(new window.Event('input'))
  }
})

afterEach(() => {
  app.unmount()
  vi.restoreAllMocks()
})

async function sendAndCopy() {
  root.querySelector('.actions .primary').click()
  root.querySelector('.actions .ghost').click()
  await nextTick()
  const body = bridge.composeFeedback.mock.lastCall[1]
  expect(bridge.copyText.mock.lastCall[0]).toBe(`收件人：${FEEDBACK_EMAIL}\n\n${body}`)
  expect(body).toContain(description)
  expect(body).toContain(contact)
  expect(body.length).toBeLessThanOrEqual(BODY_LIMIT)
  return body
}

it('邮件与复制均只在主动勾选后附带诊断，且长摘要不会挤掉联系方式', async () => {
  const toggle = root.querySelector('[role=switch]')
  expect(toggle.getAttribute('aria-checked')).toBe('false')
  const ordinary = await sendAndCopy()
  expect(ordinary).not.toContain('【诊断信息】')
  expect(bridge.getDeviceInfo).not.toHaveBeenCalled()
  expect(bridge.getLastCrash).not.toHaveBeenCalled()

  toggle.click()
  await vi.waitFor(() => expect(root.textContent).toContain('示例设备'))
  expect(bridge.getDeviceInfo).toHaveBeenCalledTimes(1)
  expect(bridge.getLastCrash).toHaveBeenCalledTimes(1)
  const detailed = await sendAndCopy()
  expect(detailed).toContain('示例设备')
  expect(detailed).toContain('【最近崩溃】')
  expect(detailed).toContain('（已截断）')

  toggle.click()
  await nextTick()
  expect(root.querySelector('.crash-row')).toBeNull()
  expect(await sendAndCopy()).toBe(ordinary)
  expect(bridge.composeFeedback).toHaveBeenCalledTimes(3)
  expect(bridge.copyText).toHaveBeenCalledTimes(3)
})

it('取消后再开启不会被上次迟到的崩溃摘要覆盖', async () => {
  let finishFirst
  bridge.getLastCrash.mockReturnValueOnce(
    new Promise((resolve) => {
      finishFirst = resolve
    })
  )
  const toggle = root.querySelector('[role=switch]')
  toggle.click()
  await nextTick()
  toggle.click()
  await nextTick()
  expect(await sendAndCopy()).not.toContain('【诊断信息】')
  toggle.click()
  await vi.waitFor(() => expect(root.textContent).toContain('示例设备'))
  finishFirst({ found: true, summary: '过期记录' })
  await nextTick()
  await nextTick()
  expect(await sendAndCopy()).not.toContain('过期记录')
})
