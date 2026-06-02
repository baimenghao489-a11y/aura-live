import axios from 'axios'
import { createLogger } from '#/logger'
import { douyinCookieManager } from '#/monitor/DouyinCookieManager'
import { DouyinLiveWS } from '#/platforms/douyin/liveWS/DouyinLiveWS'
import type { ILiveDetector } from '../IDetector'
import type { WSRoomStats, WSMessageEvent } from '#/platforms/douyin/liveWS/DouyinLiveWS'
import windowManager from '#/windowManager'
import { IPC_CHANNELS } from 'shared/ipcChannels'

const logger = createLogger('DouyinDetector')

export class DouyinDetector implements ILiveDetector {
  readonly platform: MonitorPlatform = 'douyin'
  private wsInstances = new Map<string, DouyinLiveWS>()
  private startTimes = new Map<string, number>()
  private followerCountCache = new Map<string, number>()
  private wsLikeCountCache = new Map<string, number>()
  private wsAudienceCountCache = new Map<string, number>()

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
    const requester = axios.create({ timeout: 8000, headers })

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

      let followerCount = roomUser?.follower_count || 0
      let userAvatarUrl = coverUrl
      if (followerCount) {
        this.followerCountCache.set(webId, followerCount)
      }

      if (!followerCount && secUid) {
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
            this.followerCountCache.set(webId, followerCount)
            userAvatarUrl = upUser.avatar_thumb?.url_list?.[0]
              || upUser.avatar_168x168?.url_list?.[0]
              || upUser.avatar_300x300?.url_list?.[0]
              || coverUrl
          }
        } catch (err) {
          logger.debug(`抖音 [${webId}]: 用户详情API获取失败`)
        }
      }
      if (!followerCount) {
        followerCount = this.followerCountCache.get(webId) || 0
      }

      const totalUserCount = parseInt(roomData?.stats?.total_user_str || '0', 10) || 0

      const startTime = this.startTimes.get(webId) || 0
      const wsLikeCount = this.wsLikeCountCache.get(webId) || 0
      const wsAudienceCount = this.wsAudienceCountCache.get(webId) || 0

      const finalLikeCount = wsLikeCount > likeCount ? wsLikeCount : likeCount
      const finalViewerCount = wsAudienceCount > viewerCount ? wsAudienceCount : viewerCount

      if (isLiving) {

        if (!this.wsInstances.has(webId)) {
          const cookie = douyinCookieManager.getCookie()
          const roomUser = data.user || {}
          const uniqueId = String(roomUser.unique_id || roomUser.display_id || '')
          const roomId = String(roomUser.room_id || roomData?.id_str || '')
          logger.info(`抖音 [${webId}]: 开始WS连接 roomId=${roomId} uniqueId=${uniqueId}`)

          const ws = new DouyinLiveWS({
            roomId,
            uniqueId,
            roomNum: webId,
            cookie,
          })

          ws.on('message', (msg) => {
            if (msg.type === 'room_stats') {
              const stats = msg as WSRoomStats
              if (stats.startTime) {
                this.startTimes.set(webId, stats.startTime)
                logger.debug(`抖音 [${webId}]: WS获取到开播时间=${new Date(stats.startTime).toLocaleString()}`)
              }
              if (stats.likeCount) {
                this.wsLikeCountCache.set(webId, stats.likeCount)
              }
              if (stats.audienceCount) {
                this.wsAudienceCountCache.set(webId, stats.audienceCount)
              }

              const evt: WSRealtimeEvent = {
                targetId: roomId,
                roomNum: webId,
                hostName,
                platform: 'douyin',
                onlineCount: stats.audienceCount || 0,
                startTime: this.startTimes.get(webId),
                messages: [],
                likeCount: stats.likeCount || 0,
              }
              windowManager.send(IPC_CHANNELS.tasks.monitor.wsEvent, evt)
            } else {
              const evt: WSRealtimeEvent = {
                targetId: roomId,
                roomNum: webId,
                hostName,
                platform: 'douyin',
                onlineCount: this.wsAudienceCountCache.get(webId) || 0,
                startTime: this.startTimes.get(webId),
                messages: [convertWSMessage(msg)],
                likeCount: this.wsLikeCountCache.get(webId) || 0,
              }
              windowManager.send(IPC_CHANNELS.tasks.monitor.wsEvent, evt)
            }
          })

          ws.on('error', () => {})
          ws.connect().catch(() => {})
          this.wsInstances.set(webId, ws)
        }
      } else {
        const ws = this.wsInstances.get(webId)
        if (ws) {
          ws.close()
          this.wsInstances.delete(webId)
          this.startTimes.delete(webId)
        }
      }

      logger.info(
        `抖音 [${webId}]: room_status=${data.room_status}, isLiving=${isLiving}, host=${hostName}, ` +
        `观看=${finalViewerCount}, 点赞=${finalLikeCount}, 粉丝=${followerCount}, 流=${streamUrls.length}` +
        `${startTime ? `, 开播=${new Date(startTime).toLocaleString()}` : ''}`
      )

      return {
        isLiving,
        hostName,
        roomName: title,
        title,
        followerCount,
        totalUserCount,
        startTime,
        coverUrl,
        userAvatarUrl,
        platform: 'douyin',
        roomId,
        shortId,
        streamUrls: streamUrls.length > 0 ? streamUrls : undefined,
        viewerCount: finalViewerCount,
        likeCount: finalLikeCount,
        onlineCount: finalViewerCount,
      }
    } catch (err) {
      logger.warn(`抖音 [${webId}] 检测失败:`, err instanceof Error ? err.message : String(err))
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

function convertWSMessage(msg: WSMessageEvent): WSRealtimeMessage {
  const base = { timestamp: Date.now() }
  switch (msg.type) {
    case 'chat':
      return { ...base, type: 'chat', user: { id: msg.user?.id || '', name: msg.user?.name || '' }, content: msg.content }
    case 'gift':
      return { ...base, type: 'gift', user: { id: msg.user?.id || '', name: msg.user?.name || '' }, giftName: msg.giftName, giftCount: msg.giftCount }
    case 'like':
      return { ...base, type: 'like', user: { id: msg.user?.id || '', name: msg.user?.name || '' }, count: msg.count }
    case 'welcome':
      return { ...base, type: 'welcome', user: { id: msg.user?.id || '', name: msg.user?.name || '' } }
    case 'follow':
      return { ...base, type: 'follow', user: { id: msg.user?.id || '', name: msg.user?.name || '' } }
    case 'room_stats':
      return { ...base, type: 'system' }
    default:
      return { ...base, type: 'system' }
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
