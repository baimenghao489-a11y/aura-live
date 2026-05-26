import axios from 'axios'
import { createLogger } from '#/logger'
import { douyinCookieManager } from '#/monitor/DouyinCookieManager'
import type { ILiveDetector } from '../IDetector'

const logger = createLogger('DouyinDetector')

export class DouyinDetector implements ILiveDetector {
  readonly platform: MonitorPlatform = 'douyin'

  private baseHeaders(): Record<string, string> {
    const headers: Record<string, string> = {
      'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
      'Referer': 'https://live.douyin.com/',
      'Accept-Language': 'zh-CN,zh;q=0.9',
    }
    const cookie = douyinCookieManager.getCookie()
    if (cookie) {
      headers['Cookie'] = cookie
    }
    return headers
  }

  async detect(url: string): Promise<LiveStatusInfo> {
    const webId = url.match(/live\.douyin\.com\/(\d+)/)?.[1]
    if (!webId) throw new Error('无效的抖音直播间链接: ' + url)

    logger.debug(`抖音检测 [${webId}]: 开始检测...`)

    const headers = this.baseHeaders()
    const requester = axios.create({ timeout: 15000, headers })

    try {
      const res = await requester.get<any>('https://live.douyin.com/webcast/room/web/enter/', {
        params: {
          aid: 6383,
          app_name: 'douyin_web',
          live_id: 1,
          device_platform: 'web',
          language: 'zh-CN',
          cookie_enabled: 'true',
          screen_width: 1920,
          screen_height: 1080,
          browser_language: 'zh-CN',
          browser_platform: 'Win32',
          browser_name: 'Chrome',
          browser_version: '120.0.0.0',
          web_rid: webId,
          'Room-Enter-User-Login-Ab': 0,
          is_need_double_stream: 'false',
          enter_from: 'web_live',
        },
        headers: { Referer: `https://live.douyin.com/${webId}` },
      })

      const data = res.data?.data
      if (!data) {
        logger.warn(`抖音 [${webId}]: API 无返回 (status_code=${res.data?.status_code})`)
        return { isLiving: false, hostName: '', roomName: '', platform: 'douyin' }
      }

      const roomData = data.data?.[0] || {}
      const roomUser = data.user || {}

      const isLiving = data.room_status === 0
      const hostName = roomUser?.nickname || ''
      const title = roomData?.title || ''

      const viewerCount = parseInt(roomData?.user_count_str || '0', 10) || 0
      const likeCount = roomData?.like_count || 0
      const coverUrl = roomUser?.avatar_thumb?.url_list?.[0]
        || roomData?.cover?.url_list?.[0]
        || ''

      const streamUrls = extractStreamUrls(roomData)

      const secUid = roomUser?.sec_uid || roomData?.owner?.sec_uid || ''
      const roomId = String(roomUser?.room_id || roomData?.id_str || '')
      const shortId = String(roomUser?.short_id || '')

      let followerCount = 0
      let userAvatarUrl = coverUrl

      if (secUid) {
        try {
          const upRes = await requester.get<any>('https://www.douyin.com/aweme/v1/web/user/profile/other/', {
            params: {
              sec_user_id: secUid,
              address_book_access: 2,
              from_user_page: '1',
              publish_video_strategy_type: '2',
            },
            headers: { ...headers, Referer: 'https://www.douyin.com/' },
          })
          const upUser = upRes.data?.user
          if (upUser) {
            followerCount = upUser.follower_count || 0
            userAvatarUrl = upUser.avatar_thumb?.url_list?.[0]
              || upUser.avatar_168x168?.url_list?.[0]
              || upUser.avatar_300x300?.url_list?.[0]
              || coverUrl
          }
        } catch (err) {
          logger.debug(`抖音 [${webId}]: 用户详情获取失败`)
        }
      }

      const totalUserCount = parseInt(roomData?.stats?.total_user_str || '0', 10) || 0

      logger.info(
        `抖音 [${webId}]: room_status=${data.room_status}, isLiving=${isLiving}, host=${hostName}, ` +
        `观看=${viewerCount}, 点赞=${likeCount}, 粉丝=${followerCount}, 流=${streamUrls.length}`
      )

      return {
        isLiving,
        hostName,
        roomName: title,
        title,
        viewerCount,
        likeCount,
        followerCount,
        totalUserCount,
        startTime: isLiving ? Date.now() : undefined,
        coverUrl,
        userAvatarUrl,
        platform: 'douyin',
        roomId,
        shortId,
        streamUrls: streamUrls.length > 0 ? streamUrls : undefined,
      }
    } catch (err) {
      logger.error(`抖音 [${webId}] 检测失败:`, err instanceof Error ? err.message : String(err))
      return { isLiving: false, hostName: '', roomName: '', platform: 'douyin' }
    }
  }
}

function extractStreamUrls(roomData: any): LiveStreamUrl[] {
  const streamUrls: LiveStreamUrl[] = []
  try {
    const flvMap = roomData?.stream_url?.flv_pull_url || {}
    const hlsMap = roomData?.stream_url?.hls_pull_url_map || {}
    const qualityLabels: Record<string, string> = {
      FULL_HD1: '蓝光', HD1: '超清', SD1: '高清', SD2: '标清',
      ORIGIN: '原画', UHD: '超清', HEVC: '超清',
    }
    for (const [key, url] of Object.entries(flvMap)) {
      if (url) streamUrls.push({ url: String(url), quality: qualityLabels[key] || key, format: 'flv' })
    }
    for (const [key, url] of Object.entries(hlsMap)) {
      if (url) streamUrls.push({ url: String(url), quality: qualityLabels[key] || key, format: 'm3u8' })
    }
  } catch {
  }
  return streamUrls
}

const detectors = new Map<string, ILiveDetector>()

export function getPlaywrightDetector(platform: MonitorPlatform): ILiveDetector | undefined {
  if (!detectors.has(platform)) {
    if (platform === 'douyin') {
      detectors.set(platform, new DouyinDetector())
    }
  }
  return detectors.get(platform)
}

export function hasPlaywrightDetector(platform: MonitorPlatform): boolean {
  return platform === 'douyin'
}
