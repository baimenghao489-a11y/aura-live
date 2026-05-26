import axios from 'axios'
import { wrapper } from 'axios-cookiejar-support'
import { CookieJar } from 'tough-cookie'
import { createLogger } from '#/logger'
import type { ILiveDetector } from '../IDetector'

const logger = createLogger('DouyinDetector')

const jar = new CookieJar()
const requester = wrapper(
  axios.create({
    timeout: 15000,
    jar,
    proxy: false,
    headers: {
      'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/116.0.0.0 Safari/537.36',
    },
  }),
)

export class DouyinDetector implements ILiveDetector {
  readonly platform: MonitorPlatform = 'douyin'

  async detect(url: string): Promise<LiveStatusInfo> {
    const webId = url.match(/live\.douyin\.com\/(\d+)/)?.[1]
    if (!webId) throw new Error('无效的抖音直播间链接: ' + url)

    logger.debug(`抖音检测 [${webId}]: 开始检测...`)

    try {
      await requester.get('https://live.douyin.com/', {
        headers: { Referer: 'https://live.douyin.com/' },
      })
    } catch {
    }

    try {
      const res = await requester.get<any>('https://live.douyin.com/webcast/room/web/enter/', {
        params: {
          aid: 6383,
          live_id: 1,
          device_platform: 'web',
          language: 'zh-CN',
          enter_from: 'web_live',
          cookie_enabled: 'true',
          screen_width: 1920,
          screen_height: 1080,
          browser_language: 'zh-CN',
          browser_platform: 'Win32',
          browser_name: 'Chrome',
          browser_version: '116.0.0.0',
          web_rid: webId,
          'Room-Enter-User-Login-Ab': 0,
          is_need_double_stream: 'false',
        },
        headers: {
          Referer: `https://live.douyin.com/${webId}`,
        },
      })

      const data = res.data?.data
      if (!data) {
        logger.warn(`抖音 [${webId}]: API 无返回 (status_code=${res.data?.status_code})`)
        return { isLiving: false, hostName: '', roomName: '', platform: 'douyin' }
      }

      const roomData = data.data?.[0] || {}
      const userData = data.user || {}

      const isLiving = data.room_status === 0
      const hostName = userData?.nickname || ''
      const title = roomData?.title || ''

      const viewerCount = parseInt(roomData?.stats?.user_count_str || roomData?.user_count_str || '0', 10) || 0
      const likeCount = roomData?.stats?.like_count || roomData?.like_count || 0
      const coverUrl = userData?.avatar_thumb?.url_list?.[0] || ''

      const streamUrls: LiveStreamUrl[] = []
      try {
        if (roomData?.stream_url?.live_core_sdk_data?.pull_data?.stream_data) {
          const streamDataRaw = roomData.stream_url.live_core_sdk_data.pull_data.stream_data
          const streamData = JSON.parse(streamDataRaw)
          const qualities = roomData.stream_url.live_core_sdk_data.pull_data.options?.qualities || []
          const dataMap = streamData?.data || {}

          const qualityLabels: Record<string, string> = {
            ORIGIN: '原画', UHD: '超清', FULL_HD1: '超清',
            HD1: '高清', SD1: '标清', SD2: '流畅',
          }

          for (const quality of qualities) {
            const key = quality.sdk_key
            const stream = dataMap[key]?.main
            if (stream?.flv) {
              streamUrls.push({ url: stream.flv, quality: qualityLabels[key] || quality.name, format: 'flv' })
            }
            if (stream?.hls) {
              streamUrls.push({ url: stream.hls, quality: qualityLabels[key] || quality.name, format: 'm3u8' })
            }
          }

          if (streamUrls.length > 0) {
            logger.info(`抖音 [${webId}]: 提取到 ${streamUrls.length} 个流地址 (来自 live_core_sdk_data)`)
          }
        }

        if (streamUrls.length === 0 && roomData?.stream_url?.flv_pull_url) {
          const flvMap = roomData.stream_url.flv_pull_url || {}
          const hlsMap = roomData.stream_url.hls_pull_url_map || {}
          const qualityLabels: Record<string, string> = {
            ORIGIN: '原画', FULL_HD1: '超清', HEVC: '超清',
            HD1: '高清', SD1: '标清', SD2: '流畅',
          }
          for (const [key, url] of Object.entries(flvMap)) {
            streamUrls.push({ url: String(url), quality: qualityLabels[key] || key, format: 'flv' })
          }
          for (const [key, url] of Object.entries(hlsMap)) {
            streamUrls.push({ url: String(url), quality: qualityLabels[key] || key, format: 'm3u8' })
          }
        }
      } catch (e) {
        logger.warn(`抖音 [${webId}]: 流地址解析失败: ${e instanceof Error ? e.message : String(e)}`)
      }

      logger.info(`抖音 [${webId}]: room_status=${data.room_status}, isLiving=${isLiving}, host=${hostName}, 观看=${viewerCount}, 点赞=${likeCount}, 流=${streamUrls.length}`)

      return {
        isLiving,
        hostName,
        roomName: title,
        title,
        viewerCount,
        likeCount,
        coverUrl,
        platform: 'douyin',
        startTime: isLiving ? Date.now() : undefined,
        streamUrls: streamUrls.length > 0 ? streamUrls : undefined,
      }
    } catch (err) {
      logger.error(`抖音 [${webId}] 检测失败:`, err instanceof Error ? err.message : String(err))
      return { isLiving: false, hostName: '', roomName: '', platform: 'douyin' }
    }
  }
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
