import { createLogger } from '#/logger'
import { getApiDetector, hasApiDetector } from './detectors/ApiDetector'
import { getPlaywrightDetector, hasPlaywrightDetector } from './detectors/PlaywrightDetector'
import type { ILiveDetector } from './IDetector'

const logger = createLogger('LiveMonitor')

export type LiveStatusCallback = (event: LiveMonitorEvent) => void

export class LiveMonitor {
  private target: LiveMonitorTarget
  private detector: ILiveDetector | null = null
  private prevIsLiving = false
  private running = false
  private intervalId: ReturnType<typeof setInterval> | null = null
  private liveStartTime: number | null = null
  private onEvent: LiveStatusCallback

  constructor(target: LiveMonitorTarget, onEvent: LiveStatusCallback) {
    this.target = target
    this.onEvent = onEvent

    this.initDetector()
  }

  private initDetector(): void {
    if (hasPlaywrightDetector(this.target.platform)) {
      this.detector = getPlaywrightDetector(this.target.platform)!
      logger.debug(`使用 Playwright 检测器: ${this.target.platform}`)
    } else if (hasApiDetector(this.target.platform)) {
      this.detector = getApiDetector(this.target.platform)!
      logger.debug(`使用 API 检测器: ${this.target.platform}`)
    } else {
      logger.warn(`平台无可用检测器: ${this.target.platform}，回退使用 API`)
      this.detector = getApiDetector('bilibili') || null
    }
  }

  start(): void {
    if (this.running) return
    this.running = true
    this.prevIsLiving = false

    const interval = (this.target.interval || 30) * 1000

    this.checkOnce()
    this.intervalId = setInterval(() => this.checkOnce(), interval)

    logger.info(`开始监控: ${this.target.hostName} (${this.target.platform}), 间隔: ${interval / 1000}s`)
  }

  stop(): void {
    if (!this.running) return
    this.running = false
    if (this.intervalId) {
      clearInterval(this.intervalId)
      this.intervalId = null
    }
    logger.info(`停止监控: ${this.target.hostName} (${this.target.platform})`)
  }

  isRunning(): boolean {
    return this.running
  }

  /** Dynamically update the check interval while running */
  updateInterval(newIntervalSeconds: number): void {
    // Update the target so it persists if monitor restarts
    this.target.interval = newIntervalSeconds
    if (!this.running) return
    // Reset the timer with new interval
    if (this.intervalId) {
      clearInterval(this.intervalId)
    }
    const intervalMs = newIntervalSeconds * 1000
    this.intervalId = setInterval(() => this.checkOnce(), intervalMs)
    logger.info(`更新监控间隔: ${this.target.hostName}, 新间隔: ${newIntervalSeconds}s`)
  }

  private async checkOnce(): Promise<void> {
    try {
      let status: LiveStatusInfo | null = null

      if (this.detector) {
        status = await this.detector.detect(this.target.url)
      }

      if (!status) {
        status = {
          isLiving: false,
          hostName: this.target.hostName,
          roomName: '',
          platform: this.target.platform,
        }
      }

      this.processStatus(status)
    } catch (err) {
      logger.warn(`检测失败 [${this.target.hostName}]:`, err)
      this.onEvent({
        type: 'error',
        targetId: this.target.id,
        timestamp: Date.now(),
        error: err instanceof Error ? err.message : String(err),
      })
    }
  }

  private processStatus(status: LiveStatusInfo): void {
    const now = Date.now()

    if (status.isLiving && !this.prevIsLiving) {
      this.liveStartTime = status.startTime || now
      logger.info(`[${status.hostName}] 开播了!`)
      this.onEvent({
        type: 'live_start',
        targetId: this.target.id,
        timestamp: now,
        data: { ...status, startTime: status.startTime || now },
      })
    } else if (!status.isLiving && this.prevIsLiving) {
      logger.info(`[${status.hostName}] 下播了`)
      this.onEvent({
        type: 'live_end',
        targetId: this.target.id,
        timestamp: now,
        data: {
          ...status,
          startTime: this.liveStartTime || undefined,
        },
      })
      this.liveStartTime = null
    }

    if (status.isLiving) {
      this.onEvent({
        type: 'data_snapshot',
        targetId: this.target.id,
        timestamp: now,
        data: status,
      })
    }

    this.prevIsLiving = status.isLiving
  }
}
