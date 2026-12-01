#!/usr/bin/env node
// 归档 Release 的 R8 mapping：每次发版保存一份，崩溃栈还原必须用到。
import { copyFileSync, existsSync, mkdirSync, readFileSync } from 'node:fs'

const root = new URL('..', import.meta.url)
const gradle = readFileSync(new URL('android/app/build.gradle', root), 'utf8')
const versionName = gradle.match(/versionName\s+"([^"]+)"/)?.[1]
if (!versionName) {
  console.error('[mapping] 无法从 android/app/build.gradle 读取 versionName')
  process.exit(1)
}

const source = new URL('android/app/build/outputs/mapping/release/mapping.txt', root)
if (!existsSync(source)) {
  console.error('[mapping] 未找到 mapping.txt，请先执行 assembleRelease')
  process.exit(1)
}

const outDir = new URL('release-artifacts/', root)
mkdirSync(outDir, { recursive: true })
const target = new URL(`mapping-v${versionName}.txt`, outDir)
copyFileSync(source, target)
console.log(`[mapping] 已归档：release-artifacts/mapping-v${versionName}.txt`)
