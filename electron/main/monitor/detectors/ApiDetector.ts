import { createLogger } from '#/logger'
import type { ILiveDetector } from '../IDetector'

const logger = createLogger('ApiDetector')

const USER_AGENT =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36'

async function fetchText(url: string, headers?: Record<string, string>): Promise<string> {
  const controller = new AbortController()
  const timeout = setTimeout(() => controller.abort(), 10000)
  try {
    const response = await fetch(url, {
      signal: controller.signal,
      headers: {
        'User-Agent': USER_AGENT,
        ...headers,
      },
      redirect: 'follow',
    })
    return response.text()
  } finally {
    clearTimeout(timeout)
  }
}

async function fetchJson(url: string, headers?: Record<string, string>): Promise<any> {
  const text = await fetchText(url, {
    Accept: 'application/json',
    ...headers,
  })
  return JSON.parse(text)
}

class BilibiliDetector implements ILiveDetector {
  platform: MonitorPlatform = 'bilibili'

  async detect(url: string): Promise<LiveStatusInfo> {
    const match = url.match(/live\.bilibili\.com\/(\d+)/)
    if (!match) throw new Error('无效的B站直播间链接: ' + url)
    const roomId = match[1]
    const data = await fetchJson(`https://api.live.bilibili.com/room/v1/Room/get_info?room_id=${roomId}`)
    const liveStatus = data.data?.live_status === 1
    logger.debug(`B站检测 [${roomId}]: live_status=${data.data?.live_status}, 开播=${liveStatus}`)
    return {
      isLiving: liveStatus,
      hostName: data.data?.uname || '',
      roomName: data.data?.title || '',
      title: data.data?.title,
      viewerCount: data.data?.online,
      coverUrl: data.data?.user_cover,
      platform: 'bilibili',
      startTime: liveStatus ? Date.now() : undefined,
    }
  }
}

class DouyinDetector implements ILiveDetector {
  platform: MonitorPlatform = 'douyin'

  async detect(url: string): Promise<LiveStatusInfo> {
    const webId = url.match(/live\.douyin\.com\/(\d+)/)?.[1]
    if (!webId) throw new Error('无效的抖音直播间链接: ' + url)

    const pageUrl = `https://live.douyin.com/${webId}`
    const html = await fetchText(pageUrl, {
      Referer: 'https://live.douyin.com/',
      Cookie: '', // 公开直播间不需要 cookie
    })

    // 从页面 HTML 中提取 RENDER_DATA
    let roomData: any = null
    const renderDataScript = html.match(/<script id="RENDER_DATA" type="application\/json">(.*?)<\/script>/)
    if (renderDataScript) {
      try {
        const decoded = decodeURIComponent(renderDataScript[1])
        const parsed = JSON.parse(decoded)
        roomData = parsed?.app?.initialState?.roomStore?.roomInfo?.room
          || parsed?.roomInfo?.room
          || parsed?.state?.roomStore?.roomInfo?.room
      } catch {
        // 继续尝试
      }
    }

    // 备选：从 window.__INITIAL_STATE__ 匹配
    if (!roomData) {
      const initStateMatch = html.match(/window\.__INITIAL_STATE__\s*=\s*(\{[\s\S]*?\});/)
      if (initStateMatch) {
        try {
          const parsed = JSON.parse(initStateMatch[1])
          roomData = parsed?.roomInfo?.room
        } catch {
          // continue
        }
      }
    }

    // 备选：直接从页面判断状态标签
    if (!roomData) {
      const hasLiveOff = html.includes('直播已结束') || html.includes('主播暂时离开')
      const hasLiveOn = html.includes('"status":2') || html.includes('"status":4')

      logger.debug(`抖音页面解析 [${webId}]: hasLiveOff=${hasLiveOff}, hasLiveOn=${hasLiveOn}`)

      return {
        isLiving: hasLiveOn && !hasLiveOff,
        hostName: '',
        roomName: '',
        platform: 'douyin',
        startTime: hasLiveOn ? Date.now() : undefined,
      }
    }

    const status = roomData?.status
    const isLiving = status === 2 || status === 4

    logger.debug(`抖音检测 [${webId}]: status=${status}, title=${roomData?.title}, isLiving=${isLiving}`)

    return {
      isLiving,
      hostName: roomData?.owner?.nickname || '',
      roomName: roomData?.title || '',
      title: roomData?.title,
      viewerCount: roomData?.stats?.user_count || roomData?.user_count,
      platform: 'douyin',
      startTime: isLiving ? Date.now() : undefined,
    }
  }
}

class HuyaDetector implements ILiveDetector {
  platform: MonitorPlatform = 'huya'

  async detect(url: string): Promise<LiveStatusInfo> {
    const match = url.match(/huya\.com\/(\w+)/)
    if (!match) throw new Error('无效的虎牙直播间链接: ' + url)
    const profileRoom = match[1]
    const html = await fetchText(`https://www.huya.com/${profileRoom}`)

    const streamMatch = html.match(/"streamInfo":\s*(\{[^}]+\})/)
    const nickMatch = html.match(/"nick":"([^"]+)"/)
    const introMatch = html.match(/"introduction":"([^"]*)"/)
    const isLiving = streamMatch ? streamMatch[1].includes('"isLive":true') : false

    logger.debug(`虎牙检测 [${profileRoom}]: isLiving=${isLiving}`)

    return {
      isLiving,
      hostName: nickMatch?.[1] || '',
      roomName: introMatch?.[1] || '',
      title: introMatch?.[1],
      platform: 'huya',
    }
  }
}

class DouyuDetector implements ILiveDetector {
  platform: MonitorPlatform = 'douyu'

  async detect(url: string): Promise<LiveStatusInfo> {
    const match = url.match(/douyu\.com\/(\w+)/)
    if (!match) throw new Error('无效的斗鱼直播间链接: ' + url)
    const roomId = match[1]
    const data = await fetchJson(`https://open.douyucdn.cn/api/RoomApi/room/${roomId}`)
    const roomData = data?.data
    logger.debug(`斗鱼检测 [${roomId}]: room_status=${roomData?.room_status}`)
    return {
      isLiving: roomData?.room_status === '1' || roomData?.room_status === 1,
      hostName: roomData?.owner_name || '',
      roomName: roomData?.room_name || '',
      title: roomData?.room_name,
      viewerCount: roomData?.online,
      platform: 'douyu',
    }
  }
}

const detectors: Record<string, ILiveDetector> = {
  bilibili: new BilibiliDetector(),
  douyin: new DouyinDetector(),
  huya: new HuyaDetector(),
  douyu: new DouyuDetector(),
}

export function getApiDetector(platform: MonitorPlatform): ILiveDetector | undefined {
  return detectors[platform]
}

export function hasApiDetector(platform: MonitorPlatform): boolean {
  return platform in detectors
}
