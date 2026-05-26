import { createLogger } from '#/logger'
import windowManager from '#/windowManager'
import { IPC_CHANNELS } from 'shared/ipcChannels'
import { LiveMonitor } from './LiveMonitor'
import { recordingManager } from '#/recording/RecordingManager'
import type { LiveStatusCallback } from './LiveMonitor'

const logger = createLogger('MonitorManager')

export class MonitorManager {
  private monitors: Map<string, LiveMonitor> = new Map()
  private targets: Map<string, LiveMonitorTarget> = new Map()
  private events: Map<string, LiveMonitorEvent | null> = new Map()
  private history: MonitorHistoryRecord[] = []
  private dataSnapshots: Map<string, LiveRoomData> = new Map()

  private handleEvent: LiveStatusCallback = (event) => {
    this.events.set(event.targetId, event)

    if (event.type !== 'data_snapshot') {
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
      const record: MonitorHistoryRecord = {
        id: `${event.targetId}_${event.timestamp}`,
        targetId: event.targetId,
        platform: event.data?.platform || 'douyin',
        hostName: event.data?.hostName || '',
        startTime: event.data?.startTime || event.timestamp,
        endTime: event.timestamp,
        duration: event.data?.startTime ? event.timestamp - event.data.startTime : undefined,
      }
      this.history.unshift(record)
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
        viewerCount: d.viewerCount,
        likeCount: d.likeCount,
        startTime: d.startTime,
      }
      this.dataSnapshots.set(event.targetId, snapshot)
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
    return this.events.get(targetId) || null
  }

  getHistory(targetId?: string): MonitorHistoryRecord[] {
    if (targetId) {
      return this.history.filter(h => h.targetId === targetId)
    }
    return [...this.history]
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
