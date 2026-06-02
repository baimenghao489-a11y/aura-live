import { createLogger } from '#/logger'
import { CompassListener } from '#/platforms/douyin/commentListener'
import type { BrowserSession } from '#/managers/BrowserSessionManager'

const logger = createLogger('BusinessData')

export type BusinessDataPlatform = 'douyin' | 'buyin'

export interface BusinessDataStatus {
  running: boolean
  platform: BusinessDataPlatform | null
  startedAt: number | null
  roomId: string | null
  roomName: string | null
}

class BusinessDataManager {
  private collector: CompassListener | null = null
  private platform: BusinessDataPlatform | null = null
  private startedAt: number | null = null
  private roomId: string | null = null
  private roomName: string | null = null

  getStatus(): BusinessDataStatus {
    return {
      running: this.collector !== null,
      platform: this.platform,
      startedAt: this.startedAt,
      roomId: this.roomId,
      roomName: this.roomName,
    }
  }

  async start(session: BrowserSession, platform: BusinessDataPlatform): Promise<boolean> {
    if (this.collector) {
      logger.warn('经营数据采集中，请先停止')
      return false
    }

    try {
      const collector = new CompassListener(platform, session.page)
      this.collector = collector
      this.platform = platform
      this.startedAt = Date.now()

      await collector.startCommentListener(() => {})
      logger.info(`经营数据采集已启动 (${platform})`)
      return true
    } catch (err) {
      logger.error('启动经营数据采集失败', err)
      this.stop()
      return false
    }
  }

  stop(): void {
    if (this.collector) {
      this.collector.stopCommentListener()
      this.collector = null
    }
    this.platform = null
    this.startedAt = null
    this.roomId = null
    this.roomName = null
    logger.info('经营数据采集已停止')
  }
}

export const businessDataManager = new BusinessDataManager()
