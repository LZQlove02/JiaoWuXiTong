import { httpGet, downloadFile } from './nativeHttp'

const BASE = 'https://www.lzpu.edu.cn'
const SECTIONS = {
  tzgg: '/jwysxglc/tzgg',
  bszn: '/jwysxglc/bszn'
}

const CACHE_PREFIX = 'jiaowu.cache.public.v1.'
const CALENDAR_PAGE = `${BASE}/ggfw/xl`

function toHttpsUrl(src) {
  if (!src) return ''
  if (src.startsWith('//')) return `https:${src}`
  if (src.startsWith('http://')) return `https://${src.slice(7)}`
  if (src.startsWith('https://')) return src
  return BASE + src
}
export const LIST_TTL_MS = 6 * 60 * 60 * 1000
export const ARTICLE_TTL_MS = 7 * 24 * 60 * 60 * 1000
export const CALENDAR_TTL_MS = 7 * 24 * 60 * 60 * 1000

function readCache(key) {
  try {
    const raw = localStorage.getItem(key)
    if (!raw) return null
    const value = JSON.parse(raw)
    return value && value.v === 1 ? value : null
  } catch (error) {
    return null
  }
}

function writeCache(key, payload) {
  try {
    localStorage.setItem(key, JSON.stringify({ v: 1, ...payload }))
  } catch (error) {
    // 存储空间不足时放弃缓存，不影响本次展示
  }
}

function listKey(section) {
  return `${CACHE_PREFIX}list.${section}`
}

function articleKey(section, id) {
  return `${CACHE_PREFIX}article.${section}.${id}`
}

function calendarKey() {
  return `${CACHE_PREFIX}calendar`
}

export function isCacheExpired(cachedAt, ttl) {
  if (!cachedAt) return true
  return Date.now() - cachedAt > ttl
}

export function parseArticleList(html, baseUrl = BASE) {
  const doc = new DOMParser().parseFromString(html, 'text/html')
  const items = []
  doc.querySelectorAll('ul.infoList li').forEach((li) => {
    const link = li.querySelector('a')
    if (!link) return
    const href = link.getAttribute('href') || ''
    const id = href.split('/').pop()
    if (!id) return
    // 列表只用于展示；url 不在官网白名单内时置空，避免把外站地址带进界面。
    // 请求详情时另按 id 拼接官网地址，不依赖这里的 url
    const url = resolvePublicUrl(href, baseUrl)
    items.push({
      id,
      title: (link.textContent || '').trim(),
      date: (li.querySelector('.date')?.textContent || '').trim(),
      url
    })
  })
  return items
}

const ARTICLE_ATTACHMENT = /\.(pdf|doc|docx|xls|xlsx|ppt|pptx|zip|rar|7z|txt)(?:[?#]|$)/i

function resolvePublicUrl(href, baseUrl) {
  if (!href) return ''
  try {
    const resolved = new URL(href, baseUrl || undefined)
    if (resolved.protocol !== 'https:' || resolved.hostname !== 'www.lzpu.edu.cn') return ''
    return resolved.toString()
  } catch (error) {
    return ''
  }
}

export function parseArticle(html, { id, section, url }) {
  const doc = new DOMParser().parseFromString(html, 'text/html')
  const container = doc.querySelector('.articleCon') || doc.querySelector('.content.main_content')
  if (!container) return null

  const heading = container.querySelector('h1, .articleTitle, .title')
  const paragraphs = Array.from(container.querySelectorAll('p'))
    .map((item) => item.textContent.trim())
    .filter(Boolean)

  const images = Array.from(container.querySelectorAll('img'))
    .map((img) => ({
      url: resolvePublicUrl(img.getAttribute('src'), url),
      alt: (img.getAttribute('alt') || '').trim()
    }))
    .filter((item) => item.url)

  const attachments = Array.from(container.querySelectorAll('a[href]'))
    .map((link) => {
      const href = link.getAttribute('href') || ''
      if (!ARTICLE_ATTACHMENT.test(href)) return null
      const resolved = resolvePublicUrl(href, url)
      if (!resolved) return null
      const text = (link.textContent || '').replace(/\s+/g, ' ').trim()
      let name = text
      if (!name) {
        try {
          name = decodeURIComponent(new URL(resolved).pathname.split('/').pop() || '')
        } catch (error) {
          name = ''
        }
      }
      return name ? { name, url: resolved } : null
    })
    .filter(Boolean)

  // 正文里的普通链接：附件已有独立入口，这里排除；只保留官网白名单内的地址
  const seenLinks = new Set()
  const links = []
  for (const anchor of container.querySelectorAll('a[href]')) {
    const href = anchor.getAttribute('href') || ''
    if (!href || ARTICLE_ATTACHMENT.test(href)) continue
    const resolved = resolvePublicUrl(href, url)
    const text = (anchor.textContent || '').replace(/\s+/g, ' ').trim()
    if (!resolved || !text || seenLinks.has(resolved)) continue
    seenLinks.add(resolved)
    links.push({ text, url: resolved })
    if (links.length >= 20) break
  }

  return {
    id,
    section,
    title: (heading?.textContent || doc.querySelector('h1')?.textContent || '').trim() || '详情',
    paragraphs,
    text: paragraphs.length ? '' : (container.textContent || '').replace(/\s+/g, ' ').trim(),
    images,
    attachments,
    links,
    source: '教务处官网',
    url
  }
}

export function getCachedList(section) {
  const cached = readCache(listKey(section))
  if (!cached || !Array.isArray(cached.items) || !cached.items.length) return null
  return {
    items: cached.items,
    source: cached.source,
    fetchedAt: cached.fetchedAt,
    cachedAt: cached.cachedAt,
    expired: isCacheExpired(cached.cachedAt, LIST_TTL_MS)
  }
}

export function getCachedArticle(section, id) {
  const cached = readCache(articleKey(section, id))
  if (!cached || !cached.title) return null
  return {
    id: cached.id,
    section: cached.section,
    title: cached.title,
    paragraphs: cached.paragraphs || [],
    text: cached.text || '',
    images: cached.images || [],
    attachments: cached.attachments || [],
    // 旧缓存没有 links 字段，按空列表处理
    links: cached.links || [],
    source: cached.source,
    url: cached.url,
    fetchedAt: cached.fetchedAt,
    cachedAt: cached.cachedAt,
    expired: isCacheExpired(cached.cachedAt, ARTICLE_TTL_MS)
  }
}

export async function fetchArticleList(section) {
  if (!SECTIONS[section]) throw new Error('未知栏目')

  const response = await httpGet(`${BASE}${SECTIONS[section]}`)
  if (response.status !== 200) {
    throw new Error(`教务处官网返回 ${response.status}`)
  }

  const items = parseArticleList(response.body, `${BASE}${SECTIONS[section]}`)
  if (!items.length) {
    throw new Error('页面结构变化，未能解析出公告列表')
  }

  const fetchedAt = new Date().toISOString()
  const cachedAt = Date.now()
  writeCache(listKey(section), {
    items,
    source: '教务处官网',
    fetchedAt,
    cachedAt
  })

  return { items, source: '教务处官网', fetchedAt, cachedAt }
}

export async function fetchArticle(section, id) {
  if (!SECTIONS[section]) throw new Error('未知栏目')

  const url = `${BASE}${SECTIONS[section]}/${id}`
  const response = await httpGet(url)
  if (response.status !== 200) {
    throw new Error(`教务处官网返回 ${response.status}`)
  }

  const parsed = parseArticle(response.body, { id, section, url })
  if (!parsed) {
    throw new Error('页面结构变化，未能解析正文')
  }

  const fetchedAt = new Date().toISOString()
  const cachedAt = Date.now()
  const data = { ...parsed, fetchedAt, cachedAt }

  writeCache(articleKey(section, id), data)
  return data
}

export function getCachedCalendar() {
  const cached = readCache(calendarKey())
  if (!cached || !cached.imageUrl) return null
  return {
    title: cached.title || '校历',
    imageUrl: cached.imageUrl,
    localPath: cached.localPath || '',
    pageUrl: cached.pageUrl,
    fetchedAt: cached.fetchedAt,
    cachedAt: cached.cachedAt,
    expired: isCacheExpired(cached.cachedAt, CALENDAR_TTL_MS)
  }
}

export async function fetchCalendar() {
  const response = await httpGet(CALENDAR_PAGE)
  if (response.status !== 200) {
    throw new Error(`学校官网返回 ${response.status}`)
  }

  const doc = new DOMParser().parseFromString(response.body, 'text/html')
  const image = doc.querySelector('.articleCon .conTxt img') || doc.querySelector('.articleCon img')
  if (!image) {
    throw new Error('页面结构变化，未能解析校历图片')
  }

  const src = image.getAttribute('src') || ''
  const imageUrl = toHttpsUrl(src)
  const fetchedAt = new Date().toISOString()
  const cachedAt = Date.now()

  const previous = getCachedCalendar()
  let localPath = previous && previous.imageUrl === imageUrl ? previous.localPath || '' : ''
  try {
    const downloaded = await downloadFile(imageUrl, 'calendar.jpg')
    localPath = downloaded.path || localPath
  } catch (error) {
    // 下载失败时保留旧文件（同图）或退回远程地址
  }

  const data = {
    title: '校历',
    imageUrl,
    localPath,
    pageUrl: CALENDAR_PAGE,
    fetchedAt,
    cachedAt
  }

  writeCache(calendarKey(), data)
  return data
}

export function formatFetchedAt(value) {
  if (!value) return ''
  const date = new Date(typeof value === 'number' ? value : Date.parse(value))
  if (Number.isNaN(date.getTime())) return ''
  return `${date.getMonth() + 1} 月 ${date.getDate()} 日 ${String(date.getHours()).padStart(
    2,
    '0'
  )}:${String(date.getMinutes()).padStart(2, '0')}`
}
