#!/usr/bin/env node
// 版本号一致性检查：package.json / build.gradle / README / CHANGELOG 必须使用同一 versionName。
import { readFileSync } from 'node:fs'

function read(relativePath) {
  return readFileSync(new URL(relativePath, import.meta.url), 'utf8')
}

const pkg = JSON.parse(read('../package.json'))
const gradle = read('../android/app/build.gradle')
const readme = read('../README.md')
const changelog = read('../CHANGELOG.md')

const versionName = gradle.match(/versionName\s+"([^"]+)"/)?.[1]
const versionCode = gradle.match(/versionCode\s+(\d+)/)?.[1]
const readmeMatch = readme.match(/当前版本：v([0-9.]+)\s*\/\s*versionCode\s+(\d+)/)
const changelogVersion = [...changelog.matchAll(/^##\s+\[([^\]]+)\]/gm)]
  .map((match) => match[1])
  .find((value) => value.toLowerCase() !== 'unreleased')

const errors = []
if (!versionName) errors.push('android/app/build.gradle 缺少 versionName')
if (!versionCode) errors.push('android/app/build.gradle 缺少 versionCode')
if (!readmeMatch) errors.push('README.md 缺少「当前版本：vX.Y.Z / versionCode N」')
if (!changelogVersion) errors.push('CHANGELOG.md 缺少版本标题')

if (versionName && pkg.version !== versionName) {
  errors.push(`package.json (${pkg.version}) 与 build.gradle versionName (${versionName}) 不一致`)
}
if (readmeMatch && versionName && readmeMatch[1] !== versionName) {
  errors.push(`README.md (${readmeMatch[1]}) 与 build.gradle versionName (${versionName}) 不一致`)
}
if (readmeMatch && versionCode && readmeMatch[2] !== versionCode) {
  errors.push(`README.md versionCode (${readmeMatch[2]}) 与 build.gradle (${versionCode}) 不一致`)
}
if (changelogVersion && versionName && changelogVersion !== versionName) {
  errors.push(
    `CHANGELOG.md (${changelogVersion}) 与 build.gradle versionName (${versionName}) 不一致`
  )
}

if (errors.length) {
  errors.forEach((message) => console.error(`[version] ${message}`))
  process.exit(1)
}

console.log(`[version] 一致：v${versionName} / versionCode ${versionCode}`)
