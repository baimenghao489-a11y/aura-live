import * as path from 'node:path'
import { createLogger } from '#/logger'
import { douyinCookieManager } from './DouyinCookieManager'
import type { ContentItem } from './ContentMonitor'

const logger = createLogger('DouyinContentFetcher')

let _downloadBasePath = ''

/**
 * 设置内容下载存储的根目录。需在 app ready 后调用。
 */
export function setContentDownloadPath(userDataPath: string): void {
  _downloadBasePath = path.join(userDataPath, 'Downloads', 'ContentMonitor')
}

const USER_AGENT = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/134.0.0.0 Safari/537.36'

let abogusModule: { getAbogus: (query: string, userAgent: string) => string } | null = null

async function ensureAbogus() {
  if (!abogusModule) {
    abogusModule = await import('../platforms/douyin/liveWS/abogus.js') as any
  }
  return abogusModule!
}

export async function fetchDouyinUserPosts(secUserId: string, authorName: string): Promise<ContentItem[]> {
  try {
    const cookie = douyinCookieManager.getCookie()
    const msToken = generateMsToken(40)

    const baseParams: Record<string, string> = {
      sec_user_id: secUserId,
      count: '20',
      max_cursor: '0',
      aid: '6383',
      publish_video_strategy_type: '2',
      msToken,
    }

    const paramStr = Object.entries(baseParams)
      .map(([k, v]) => `${k}=${encodeURIComponent(v)}`)
      .join('&')

    const abogus = await ensureAbogus()
    const aBogus = abogus.getAbogus(paramStr, USER_AGENT)

    const url = `https://www.douyin.com/aweme/v1/web/aweme/post/?${paramStr}&a_bogus=${encodeURIComponent(aBogus)}`

    const resp = await fetch(url, {
      headers: {
        'User-Agent': USER_AGENT,
        'Referer': 'https://www.douyin.com/',
        'Accept': 'application/json, text/plain, */*',
        'Accept-Language': 'zh-CN,zh;q=0.9',
        'Cookie': cookie || '',
      },
      signal: AbortSignal.timeout(20000),
    })

    if (!resp.ok) {
      logger.warn(`抖音内容获取失败: ${authorName} status=${resp.status}`)
      return []
    }

    const text = await resp.text()
    if (!text) {
      logger.warn(`抖音内容获取异常: ${authorName} 返回空响应（Cookie可能已过期或被风控）`)
      return []
    }

    let data: any
    try {
      data = JSON.parse(text)
    } catch {
      logger.warn(`抖音内容获取异常: ${authorName} 返回非JSON响应（前200字符: ${text.substring(0, 200)}）`)
      return []
    }

    if (data.status_code !== 0) {
      logger.warn(`抖音内容获取异常: ${authorName} status_code=${data.status_code} msg=${data.status_msg || ''}`)
      return []
    }

    if (!data.aweme_list) {
      logger.warn(`抖音内容获取异常: ${authorName} aweme_list 为空`)
      return []
    }

    const items: ContentItem[] = data.aweme_list.map((aweme: any) => {
      const playUrls = aweme.video?.play_addr?.url_list
      const downloadUrl = (playUrls as string[])?.find(u => u.startsWith('http'))
      return {
        id: aweme.aweme_id,
        title: aweme.desc || '',
        description: aweme.desc || undefined,
        url: `https://www.douyin.com/video/${aweme.aweme_id}`,
        picUrl: aweme.video?.cover?.url_list?.[0] || aweme.images?.[0]?.url_list?.[0],
        downloadUrl,
        timestamp: aweme.create_time ? aweme.create_time * 1000 : undefined,
        authorName,
        authorId: secUserId,
      }
    })

    logger.info(`抖音内容获取成功: ${authorName}, 共 ${items.length} 条`)
    return items
  } catch (error) {
    logger.error(`抖音内容获取异常: ${authorName}`, error)
    return []
  }
}

export async function downloadDouyinVideo(
  awemeId: string,
  authorName: string,
  options?: {
    title?: string
    onProgress?: (received: number, total: number) => void
  },
): Promise<string | null> {
  const fs = await import('node:fs')

  const base = _downloadBasePath || path.join(process.cwd(), 'Downloads', 'ContentMonitor')
  const outputDir = path.join(base, 'douyin', authorName.replace(/[<>:"/\\|?*]/g, '_'))
  fs.mkdirSync(outputDir, { recursive: true })

  const titlePart = options?.title
    ? options.title.replace(/[<>:"/\\|?*]/g, '_').slice(0, 20)
    : awemeId
  const fileName = `${titlePart}_${awemeId}.mp4`
  const filePath = path.join(outputDir, fileName)

  if (fs.existsSync(filePath)) {
    logger.info(`抖音视频已存在: ${authorName}/${fileName}`)
    return filePath
  }

  // Retry up to 3 times with backoff
  const MAX_RETRIES = 3
  for (let attempt = 1; attempt <= MAX_RETRIES; attempt++) {
    try {
      let downloadUrl = await getDownloadUrlFromAwemeId(awemeId)
      if (!downloadUrl) {
        logger.error(`抖音视频下载失败: 无法获取下载地址 ${authorName}/${awemeId} (尝试 ${attempt}/${MAX_RETRIES})`)
        if (attempt < MAX_RETRIES) {
          await sleep(2000 * attempt) // exponential backoff: 2s, 4s
          continue
        }
        return null
      }

      const resp = await fetch(downloadUrl, {
        headers: {
          'User-Agent': USER_AGENT,
          'Referer': 'https://www.douyin.com/',
          'Origin': 'https://www.douyin.com',
          'Accept': 'video/webm,video/ogg,video/mp4,video/*;q=0.9,application/ogg;q=0.7,audio/*;q=0.6,*/*;q=0.5',
          'Accept-Language': 'zh-CN,zh;q=0.9,en;q=0.8',
          'Range': 'bytes=0-',
        },
        signal: AbortSignal.timeout(300000),
      })

      if (!resp.ok) {
        throw new Error(`HTTP ${resp.status}: ${resp.statusText}`)
      }

      const total = parseInt(resp.headers.get('content-length') || '0', 10)
      const reader = resp.body!.getReader()
      const chunks: Uint8Array[] = []
      let received = 0
      let lastReportedPct = -1

      while (true) {
        const { done, value } = await reader.read()
        if (done) break
        chunks.push(value)
        received += value.length
        // Throttle progress to every 5% change to avoid flicker
        if (total > 0) {
          const currentPct = Math.round((received / total) * 100)
          if (currentPct !== lastReportedPct) {
            lastReportedPct = currentPct
            options?.onProgress?.(received, total)
          }
        }
      }

      // Force final 100% report
      if (total > 0 && lastReportedPct < 100) {
        options?.onProgress?.(total, total)
      }

      const buffer = Buffer.concat(chunks)
      fs.writeFileSync(filePath, buffer)
      logger.info(`抖音视频下载成功: ${authorName}/${fileName} (${(buffer.length / 1024 / 1024).toFixed(1)}MB)`)
      return filePath
    } catch (error) {
      logger.error(`抖音视频下载失败: ${authorName}/${awemeId} (尝试 ${attempt}/${MAX_RETRIES})`, error)
      if (attempt < MAX_RETRIES) {
        const waitMs = 2000 * attempt
        logger.info(`等待 ${waitMs}ms 后重试...`)
        await sleep(waitMs)
      }
    }
  }

  return null
}

async function getDownloadUrlFromAwemeId(awemeId: string): Promise<string | null> {
  try {
    const cookie = douyinCookieManager.getCookie()
    const msToken = generateMsToken(40)

    const baseParams: Record<string, string> = {
      aweme_id: awemeId,
      aid: '6383',
      msToken,
    }

    const paramStr = Object.entries(baseParams)
      .map(([k, v]) => `${k}=${encodeURIComponent(v)}`)
      .join('&')

    const abogus = await ensureAbogus()
    const aBogus = abogus.getAbogus(paramStr, USER_AGENT)

    const url = `https://www.douyin.com/aweme/v1/web/aweme/detail/?${paramStr}&a_bogus=${encodeURIComponent(aBogus)}`

    const resp = await fetch(url, {
      headers: {
        'User-Agent': USER_AGENT,
        'Referer': 'https://www.douyin.com/',
        'Accept': 'application/json, text/plain, */*',
        'Accept-Language': 'zh-CN,zh;q=0.9',
        'Cookie': cookie || '',
      },
      signal: AbortSignal.timeout(10000),
    })

    if (!resp.ok) return null

    const text = await resp.text()
    if (!text) return null

    let data: any
    try {
      data = JSON.parse(text)
    } catch {
      return null
    }

    if (data.status_code !== 0 || !data.aweme_detail) return null

    const playUrls = data.aweme_detail.video?.play_addr?.url_list
    return playUrls?.find((u: string) => u.startsWith('http')) || null
  } catch (error) {
    logger.error(`获取抖音视频下载地址失败: ${awemeId}`, error)
    return null
  }
}

function generateMsToken(length: number): string {
  const chars = 'abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789'
  let result = ''
  for (let i = 0; i < length; i++) {
    result += chars.charAt(Math.floor(Math.random() * chars.length))
  }
  return result
}

function sleep(ms: number): Promise<void> {
  return new Promise(resolve => setTimeout(resolve, ms))
}
