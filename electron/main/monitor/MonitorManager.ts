import { createLogger } from '#/logger'
import windowManager from '#/windowManager'
import { IPC_CHANNELS } from 'shared/ipcChannels'
import { LiveMonitor } from './LiveMonitor'
import { recordingManager } from '#/recording/RecordingManager'
import type { LiveStatusCallback } from './LiveMonitor'
import * as fs from 'node:fs'
import * as path from 'node:path'

const logger = createLogger('MonitorManager')

export class MonitorManager {
  private monitors: Map<string, LiveMonitor> = new Map()
  private targets: Map<string, LiveMonitorTarget> = new Map()
  private events: Map<string, LiveMonitorEvent | null> = new Map()
  private history: MonitorHistoryRecord[] = []
  private dataSnapshots: Map<string, LiveRoomData> = new Map()

  constructor() {
    this.loadPersistedHistory()
  }

  private get historyFilePath(): string {
    return path.join(process.cwd(), 'monitor-history.json')
  }

  private loadPersistedHistory(): void {
    try {
      if (fs.existsSync(this.historyFilePath)) {
        const raw = JSON.parse(fs.readFileSync(this.historyFilePath, 'utf-8'))
        if (Array.isArray(raw)) this.history = raw
        logger.info(`加载监控历史: ${this.history.length} 条记录`)
      }
    } catch (err) {
      logger.warn('加载监控历史失败', err)
    }
  }

  private savePersistedHistory(): void {
    try {
      fs.writeFileSync(this.historyFilePath, JSON.stringify(this.history, null, 2))
    } catch (err) {
      logger.error('保存监控历史失败', err)
    }
  }

  private handleEvent: LiveStatusCallback = (event) => {
    if (event.type !== 'data_snapshot') {
      this.events.set(event.targetId, event)
      windowManager.send(IPC_CHANNELS.tasks.monitor.monitorEvent, event)
    }

    if (event.type === 'live_start' && event.data?.streamUrls?.length) {
      const target = this.targets.get(event.targetId)
      if (target?.enableRecording) {
        const bestUrl = event.data.streamUrls[0].url
        logger.info(`自动录制: ${event.data.hostName} (${event.targetId})`)
        recordingManager.startRecording(event.targetId, bestUrl, event.data.hostName, event.data.platform)
      }
    }

    if (event.type === 'live_end') {
      recordingManager.stopRecording(event.targetId)
      const lastSnapshot = this.dataSnapshots.get(event.targetId)
      const target = this.targets.get(event.targetId)
      const hostName = event.data?.hostName || lastSnapshot?.hostName || target?.alias || target?.hostName || ''
      const platform = event.data?.platform || lastSnapshot?.platform || target?.platform || 'douyin'
      const record: MonitorHistoryRecord = {
        id: `${event.targetId}_${event.timestamp}`,
        targetId: event.targetId,
        platform,
        hostName,
        startTime: event.data?.startTime || event.timestamp,
        endTime: event.timestamp,
        duration: event.data?.startTime ? event.timestamp - event.data.startTime : undefined,
      }
      this.history.unshift(record)
      this.savePersistedHistory()
      this.trimHistory()
    }
    if (event.type === 'data_snapshot' && event.data) {
      const d = event.data
      const snapshot: LiveRoomData = {
        targetId: event.targetId,
        timestamp: event.timestamp,
        hostName: d.hostName,
        roomName: d.roomName,
        title: d.title || d.roomName,
        platform: d.platform,
        isLiving: true,
        viewerCount: d.viewerCount,
        likeCount: d.likeCount,
        followerCount: d.followerCount,
        giftAmount: d.giftAmount,
        commentCount: d.commentCount,
        orderCount: d.orderCount,
        startTime: d.startTime,
        roomId: d.roomId,
        shortId: d.shortId,
        onlineCount: d.onlineCount,
        totalUserCount: d.totalUserCount,
        userAvatarUrl: d.userAvatarUrl,
        shareUrl: d.shareUrl,
        subCount: d.subCount,
        statusCode: d.statusCode,
        products: d.products,
        giftUsers: d.giftUsers,
        streamUrls: d.streamUrls,
      }
      this.dataSnapshots.set(event.targetId, snapshot)
    }

    if (event.type === 'live_end') {
      const existing = this.dataSnapshots.get(event.targetId)
      if (existing) {
        existing.isLiving = false
      }
    }
  }

  addTarget(target: LiveMonitorTarget): void {
    this.targets.set(target.id, target)
    logger.info(`添加监控目标: ${target.hostName} (${target.platform})`)
  }

  updateTarget(targetId: string, updates: Partial<LiveMonitorTarget>): { ok: boolean; error?: string } {
    const existing = this.targets.get(targetId)
    if (!existing) {
      return { ok: false, error: `监控目标不存在: ${targetId}` }
    }
    const wasRunning = this.monitors.get(targetId)?.isRunning()
    if (wasRunning) {
      this.stopMonitor(targetId)
    }
    const updated = { ...existing, ...updates }
    this.targets.set(targetId, updated)
    if (wasRunning) {
      this.startMonitor(targetId)
    }
    logger.info(`更新监控目标: ${updated.hostName} (${updated.platform})`)
    return { ok: true }
  }

  removeTarget(targetId: string): void {
    this.stopMonitor(targetId)
    this.targets.delete(targetId)
    this.events.delete(targetId)
    logger.info(`移除监控目标: ${targetId}`)
  }

  getTargets(): { targets: LiveMonitorTarget[]; monitoringIds: string[] } {
    return {
      targets: Array.from(this.targets.values()),
      monitoringIds: Array.from(this.monitors.keys()).filter(id => this.monitors.get(id)?.isRunning()),
    }
  }

  startMonitor(targetId: string): { ok: boolean; error?: string } {
    const target = this.targets.get(targetId)
    if (!target) {
      const msg = `监控目标不存在: ${targetId}，请先添加目标`
      logger.warn(msg)
      return { ok: false, error: msg }
    }

    const existing = this.monitors.get(targetId)
    if (existing?.isRunning()) {
      return { ok: true }
    }

    const monitor = new LiveMonitor(target, this.handleEvent)
    monitor.start()
    this.monitors.set(targetId, monitor)

    windowManager.send(IPC_CHANNELS.tasks.monitor.monitorEvent, {
      type: 'monitor_started',
      targetId,
      timestamp: Date.now(),
    })

    return { ok: true }
  }

  stopMonitor(targetId: string): { ok: boolean } {
    const monitor = this.monitors.get(targetId)
    if (!monitor) {
      return { ok: true }
    }
    monitor.stop()
    this.monitors.delete(targetId)

    windowManager.send(IPC_CHANNELS.tasks.monitor.monitorEvent, {
      type: 'monitor_stopped',
      targetId,
      timestamp: Date.now(),
    })

    return { ok: true }
  }

  isMonitoring(targetId: string): boolean {
    const monitor = this.monitors.get(targetId)
    return !!monitor?.isRunning()
  }

  getStatus(targetId: string): LiveMonitorEvent | null {
    const event = this.events.get(targetId)
    if (event) return event
    const snapshot = this.dataSnapshots.get(targetId)
    if (snapshot?.isLiving) {
      return {
        type: 'live_start',
        targetId,
        timestamp: snapshot.timestamp,
        data: {
          isLiving: true,
          hostName: snapshot.hostName,
          roomName: snapshot.roomName,
          title: snapshot.title,
          platform: snapshot.platform,
          viewerCount: snapshot.viewerCount,
          likeCount: snapshot.likeCount,
          followerCount: snapshot.followerCount,
          startTime: snapshot.startTime,
          streamUrls: snapshot.streamUrls,
          roomId: snapshot.roomId,
          shortId: snapshot.shortId,
          userAvatarUrl: snapshot.userAvatarUrl,
        } as LiveStatusInfo,
      }
    }
    return null
  }

  getHistory(targetId?: string): MonitorHistoryRecord[] {
    if (targetId) {
      return this.history.filter(h => h.targetId === targetId)
    }
    return [...this.history]
  }

  updateHistoryLiveStats(historyId: string, stats: {
    tradeStats?: LiveTradeStats
    trafficStats?: LiveTrafficStats
    conversionStats?: LiveConversionStats
    paidTrafficStats?: LivePaidTrafficStats
  }): boolean {
    const record = this.history.find(h => h.id === historyId)
    if (!record) {
      return false
    }
    if (stats.tradeStats) record.tradeStats = stats.tradeStats
    if (stats.trafficStats) record.trafficStats = stats.trafficStats
    if (stats.conversionStats) record.conversionStats = stats.conversionStats
    if (stats.paidTrafficStats) record.paidTrafficStats = stats.paidTrafficStats
    this.savePersistedHistory()
    return true
  }

  getRoomData(targetId?: string): LiveRoomData[] {
    if (targetId) {
      const snapshot = this.dataSnapshots.get(targetId)
      return snapshot ? [snapshot] : []
    }
    return Array.from(this.dataSnapshots.values())
  }

  private trimHistory(): void {
    if (this.history.length > 1000) {
      this.history = this.history.slice(0, 1000)
    }
  }

  startAll(): void {
    for (const target of this.targets.values()) {
      this.startMonitor(target.id)
    }
  }

  stopAll(): void {
    for (const [id, monitor] of this.monitors) {
      monitor.stop()
    }
    this.monitors.clear()
  }
}

export const monitorManager = new MonitorManager()
