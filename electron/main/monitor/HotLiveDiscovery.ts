import axios from 'axios'
import { createLogger } from '#/logger'
import { douyinCookieManager } from './DouyinCookieManager'
import { getAllHistory } from '#/database/dao/monitorHistoryDao'

const logger = createLogger('HotLiveDiscovery')

export interface HotLiveRoom {
  roomId: string
  hostName: string
  viewerCount: number
  category: string
  heatScore: number
  coverUrl?: string
  platform: MonitorPlatform
  isLiving: boolean
  url?: string
  source: string
}

const USER_AGENT = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/134.0.0.0 Safari/537.36'

export class HotLiveDiscovery {
  static async discover(platform?: string): Promise<HotLiveRoom[]> {
    const targetPlatform = platform || 'douyin'
    logger.info(`开始发现热门直播间, platform=${targetPlatform}`)

    if (targetPlatform === 'douyin') {
      // Strategy 1: 抓取 live.douyin.com 首页，提取 __INITIAL_STATE__ 推荐直播间
      const scrapedRooms = await this.discoverFromWebPage()
      if (scrapedRooms.length > 0) {
        logger.info(`热门发现: 首页抓取到 ${scrapedRooms.length} 个直播间`)
        return scrapedRooms.slice(0, 30)
      }

      // Strategy 2: 从监控历史中提取热门主播（兜底）
      const historyRooms = this.discoverFromHistory()
      if (historyRooms.length > 0) {
        logger.info(`热门发现: 监控历史提取到 ${historyRooms.length} 个主播`)
        return historyRooms.slice(0, 30)
      }

      logger.warn('热门发现: 所有策略均未返回数据')
    }

    return []
  }

  /**
   * Strategy 1: 抓取抖音直播首页 HTML 提取推荐直播间
   * 使用项目中已验证的 axios + Cookie 模式
   */
  private static async discoverFromWebPage(): Promise<HotLiveRoom[]> {
    const cookie = douyinCookieManager.getCookie()
    const headers: Record<string, string> = {
      'User-Agent': USER_AGENT,
      'Accept': 'text/html,application/xhtml+xml,application/xml;q=0.9,image/avif,image/webp,*/*;q=0.8',
      'Accept-Language': 'zh-CN,zh;q=0.9',
      'Accept-Encoding': 'gzip, deflate, br',
    }
    if (cookie) headers['Cookie'] = cookie

    // 方式 A: 从 live.douyin.com 首页提取 __INITIAL_STATE__
    try {
      const res = await axios.get('https://live.douyin.com/', {
        headers: { ...headers, Referer: 'https://live.douyin.com/' },
        timeout: 15000,
        responseType: 'text',
      })

      const html = res.data as string
      const rooms = this.extractRoomsFromHtml(html)
      if (rooms.length > 0) return rooms
    } catch (err) {
      logger.warn('live.douyin.com 首页抓取失败', err instanceof Error ? err.message : String(err))
    }

    // 方式 B: 尝试从 www.douyin.com 热门页提取（Cookie 可能不同）
    try {
      const res = await axios.get('https://www.douyin.com/', {
        headers: { ...headers, Referer: 'https://www.douyin.com/' },
        timeout: 15000,
        responseType: 'text',
      })

      const html = res.data as string
      const rooms = this.extractRoomsFromHtml(html)
      if (rooms.length > 0) return rooms
    } catch (err) {
      logger.warn('www.douyin.com 首页抓取失败', err instanceof Error ? err.message : String(err))
    }

    return []
  }

  /**
   * 从 HTML 中提取推荐直播间
   */
  private static extractRoomsFromHtml(html: string): HotLiveRoom[] {
    const rooms: HotLiveRoom[] = []

    // 尝试提取 __INITIAL_STATE__ JSON
    const stateMatch = html.match(/<script[^>]*>window\.__INITIAL_STATE__\s*=\s*(\{[\s\S]*?\});?\s*<\/script>/)
    if (!stateMatch?.[1]) {
      logger.debug('HTML 中未找到 __INITIAL_STATE__')
      return rooms
    }

    try {
      const state = JSON.parse(stateMatch[1])

      // 尝试多种可能的 key 路径
      const possibleRoomSources = [
        state.roomMap,
        state.roomStore,
        state.liveRoom,
        state.roomInfo,
        state.recommendRoom,
        state.recommendLive,
        state.liveList,
        state.recommendList,
        state.hotList,
        state.data?.roomList,
        state.data?.hotRoomList,
        state.data?.recommendList,
        state.data?.liveList,
      ]

      for (const source of possibleRoomSources) {
        if (!source) continue
        const items = Array.isArray(source) ? source : Object.values(source)
        if (items.length === 0) continue

        for (const item of items) {
          try {
            if (!item) continue
            const room = item.room || item
            const idStr = String(room.id_str || room.room_id || room.web_rid || room.id || '')
            if (!idStr || idStr === 'undefined' || idStr === 'null') continue

            const hostName = room.owner?.nickname
              || room.anchor?.nickname
              || room.nickname
              || room.author?.nickname
              || room.user?.nickname
              || '未知主播'

            const viewerCount = parseInt(String(
              room.stats?.user_count
              || room.user_count_str
              || room.viewer_count
              || room.online_user_count
              || 0
            ), 10) || 0

            const category = room.category
              || room.tag
              || room.game_name
              || room.gameLabel
              || '其他'

            const heatScore = parseInt(String(
              room.hot_score
              || room.rank_score
              || room.heat
              || viewerCount
              || 0
            ), 10) || 0

            const coverUrl = room.cover?.url_list?.[0]
              || room.room_cover?.url_list?.[0]
              || room.avatar_thumb?.url_list?.[0]

            rooms.push({
              roomId: idStr,
              hostName,
              viewerCount,
              category,
              heatScore,
              coverUrl,
              platform: 'douyin',
              isLiving: true,
              url: `https://live.douyin.com/${idStr}`,
              source: 'api',
            })
          } catch {}
        }

        if (rooms.length > 0) break
      }
    } catch (err) {
      logger.warn('__INITIAL_STATE__ 解析失败', err instanceof Error ? err.message : String(err))
    }

    // 按观看人数降序
    rooms.sort((a, b) => b.viewerCount - a.viewerCount)
    logger.info(`从 ${rooms.length} 个推荐直播间中提取数据`)
    return rooms
  }

  /**
   * Strategy 3: 从监控历史中提取热门主播（兜底）
   */
  private static discoverFromHistory(): HotLiveRoom[] {
    try {
      const histories = getAllHistory()
      if (histories.length === 0) return []

      const hostMap = new Map<string, {
        hostName: string
        totalDuration: number
        count: number
        latestTime: number
      }>()

      for (const h of histories) {
        const key = h.hostName
        const existing = hostMap.get(key)
        if (existing) {
          existing.count++
          existing.totalDuration += (h.duration || (h.endTime ? h.endTime - h.startTime : 0))
          existing.latestTime = Math.max(existing.latestTime, h.startTime)
        } else {
          hostMap.set(key, {
            hostName: h.hostName,
            totalDuration: h.duration || (h.endTime ? h.endTime - h.startTime : 0),
            count: 1,
            latestTime: h.startTime,
          })
        }
      }

      const now = Date.now()
      return [...hostMap.entries()]
        .filter(([_, info]) => (now - info.latestTime) < 7 * 24 * 3600 * 1000)
        .map(([hostName, info]) => {
          const daysSinceLive = (now - info.latestTime) / (24 * 3600 * 1000)
          const recencyScore = Math.max(0, 70 - daysSinceLive * 10)
          const frequencyScore = Math.min(50, info.count * 10)
          const durationScore = Math.min(30, info.totalDuration / 3600 * 3)
          const heatScore = Math.round(recencyScore + frequencyScore + durationScore)

          return {
            roomId: `history_${hostName}`,
            hostName,
            viewerCount: 0,
            category: '历史热门',
            heatScore,
            platform: 'douyin' as MonitorPlatform,
            isLiving: false,
            source: 'history' as const,
          }
        })
        .sort((a, b) => b.heatScore - a.heatScore)
    } catch {
      return []
    }
  }
}
