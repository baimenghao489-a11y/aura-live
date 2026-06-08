import { createLogger } from '#/logger'
import windowManager from '#/windowManager'
import { IPC_CHANNELS } from 'shared/ipcChannels'
import { LiveMonitor } from './LiveMonitor'
import { recordingManager } from '#/recording/RecordingManager'
import type { LiveStatusCallback } from './LiveMonitor'
import { monitorTargetDao, monitorHistoryDao, snapshotDao } from '#/database'
import { buildNotifyPayload, notifyAll } from '#/notifier/NotifierManager'

const logger = createLogger('MonitorManager')

export class MonitorManager {
  private monitors: Map<string, LiveMonitor> = new Map()
  private targets: Map<string, LiveMonitorTarget> = new Map()
  private events: Map<string, LiveMonitorEvent | null> = new Map()
  private history: MonitorHistoryRecord[] = []
  private dataSnapshots: Map<string, LiveRoomData> = new Map()
  private initialized = false

  /** 监控启动/停止时的外部钩子 */
  private static startHooks: ((target: LiveMonitorTarget) => void)[] = []
  private static stopHooks: ((targetId: string) => void)[] = []

  static addStartHook(cb: (target: LiveMonitorTarget) => void): void {
    this.startHooks.push(cb)
  }

  static addStopHook(cb: (targetId: string) => void): void {
    this.stopHooks.push(cb)
  }

  /** 罗盘数据暂存，keyed by targetId 或 hostName，下次 live_end 时消费 */
  private static compassSnapshotStore = new Map<string, {
    tradeStats?: LiveTradeStats
    trafficStats?: LiveTrafficStats
    conversionStats?: LiveConversionStats
    paidTrafficStats?: LivePaidTrafficStats
  }>()

  static saveCompassSnapshot(key: string, data: {
    tradeStats?: LiveTradeStats
    trafficStats?: LiveTrafficStats
    conversionStats?: LiveConversionStats
    paidTrafficStats?: LivePaidTrafficStats
  }): void {
    const existing = this.compassSnapshotStore.get(key) || {}
    this.compassSnapshotStore.set(key, { ...existing, ...data })
  }

  private static consumeCompassSnapshot(key: string): {
    tradeStats?: LiveTradeStats
    trafficStats?: LiveTrafficStats
    conversionStats?: LiveConversionStats
    paidTrafficStats?: LivePaidTrafficStats
  } | null {
    const data = this.compassSnapshotStore.get(key)
    if (data) this.compassSnapshotStore.delete(key)
    return data || null
  }

  constructor() {}

  initialize(): void {
    if (this.initialized) return
    this.initialized = true
    this.loadPersistedHistory()
    this.loadPersistedTargets()
    this.autoRestoreMonitors()
  }

  private loadPersistedHistory(): void {
    try {
      this.history = monitorHistoryDao.getAllHistory()
      logger.info(`加载监控历史: ${this.history.length} 条记录`)
    } catch (err) {
      logger.warn('加载监控历史失败', err)
    }
  }

  private loadPersistedTargets(): void {
    try {
      const targets = monitorTargetDao.getAllTargets()
      for (const target of targets) {
        this.targets.set(target.id, target)
      }
      logger.info(`加载监控目标: ${targets.length} 个`)
    } catch (err) {
      logger.warn('加载监控目标失败', err)
    }
  }

  private autoRestoreMonitors(): void {
    try {
      const runningTargets = monitorTargetDao.getRunningTargets()
      logger.info(`自动恢复监控: ${runningTargets.length} 个需要恢复`)
      for (const target of runningTargets) {
        logger.info(`自动启动监控: ${target.hostName} (${target.platform})`)
        const result = this.startMonitor(target.id)
        if (!result.ok) {
          logger.warn(`自动恢复监控失败: ${target.hostName} - ${result.error}`)
          monitorTargetDao.setTargetRunning(target.id, false)
        }
      }

      logger.info(`自动启动监控: ${runningTargets.length} 个，状态由实时事件推送`)
      // Status is pushed in real-time via handleEvent → useMonitorEvents on frontend.
      // Frontend also polls getStatus every 5s as a safety net.
    } catch (err) {
      logger.error('自动恢复监控失败', err)
    }
  }

  private handleEvent: LiveStatusCallback = (event) => {
    if (event.type !== 'data_snapshot') {
      this.events.set(event.targetId, event)
      windowManager.send(IPC_CHANNELS.tasks.monitor.monitorEvent, event)
    }

    if (event.type === 'live_start' && event.data?.streamUrls?.length) {
      const target = this.targets.get(event.targetId)
      const recordingConfig = recordingManager.getConfig()
      if (recordingConfig.autoRecord || target?.enableRecording) {
        const bestUrl = event.data.streamUrls[0].url
        logger.info(`自动录制: ${event.data.hostName} (${event.targetId})`)
        recordingManager.startRecording(event.targetId, bestUrl, event.data.hostName, event.data.platform)
      }

      // 开播推送
      if (target?.notifyOnLiveStart) {
        const hostName = event.data.hostName || target.hostName
        const now = new Date()
        notifyAll(buildNotifyPayload(
          hostName,
          now.toLocaleString('zh-CN'),
          '',
          event.data.platform || target.platform,
          event.data.roomName || event.data.title || '',
          '', '', '', '',
          [`开播时间: ${now.toLocaleTimeString('zh-CN')}`],
          '',
          'live_start',
        ))
      }
    }

    if (event.type === 'live_end') {
      recordingManager.stopRecording(event.targetId)
      const lastSnapshot = this.dataSnapshots.get(event.targetId)
      this.dataSnapshots.delete(event.targetId)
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

      const compassData = MonitorManager.consumeCompassSnapshot(event.targetId)
        || MonitorManager.consumeCompassSnapshot(hostName)
        || MonitorManager.consumeCompassSnapshot('__global__')
      if (compassData) {
        if (compassData.tradeStats) record.tradeStats = compassData.tradeStats
        if (compassData.trafficStats) record.trafficStats = compassData.trafficStats
        if (compassData.conversionStats) record.conversionStats = compassData.conversionStats
        if (compassData.paidTrafficStats) record.paidTrafficStats = compassData.paidTrafficStats
      }

      this.history.unshift(record)
      try {
        monitorHistoryDao.insertHistory(record)
        this.trimHistory()
      } catch (err) {
        logger.error('保存监控历史失败', err)
      }

      // 下播推送
      if (target?.notifyOnLiveEnd) {
        const hostName = event.data?.hostName || lastSnapshot?.hostName || target?.alias || target?.hostName || ''
        const startTime = event.data?.startTime
        const duration = startTime ? Math.floor((event.timestamp - startTime) / 1000) : 0
        const durationStr = duration > 3600
          ? `${Math.floor(duration / 3600)}h${Math.floor((duration % 3600) / 60)}min`
          : `${Math.floor(duration / 60)}min`
        const gmv = record.tradeStats ? `¥${record.tradeStats.paidGMV.toFixed(2)}` : ''
        const orders = record.tradeStats ? `${record.tradeStats.paidOrders} 单` : ''
        notifyAll(buildNotifyPayload(
          hostName,
          new Date().toLocaleString('zh-CN'),
          durationStr,
          platform,
          '',
          gmv, '', orders, '',
          startTime ? [`开播: ${new Date(startTime).toLocaleTimeString('zh-CN')}`, `下播: ${new Date(event.timestamp).toLocaleTimeString('zh-CN')}`] : [],
          '',
          'live_end',
        ))
      }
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

      try {
        snapshotDao.insertSnapshot({
          targetId: event.targetId,
          timestamp: event.timestamp,
          viewerCount: d.viewerCount ?? null,
          likeCount: d.likeCount ?? null,
          followerCount: d.followerCount ?? null,
          giftAmount: d.giftAmount ?? null,
          commentCount: d.commentCount ?? null,
          orderCount: d.orderCount ?? null,
          onlineCount: d.onlineCount ?? null,
          totalUserCount: d.totalUserCount ?? null,
          totalPV: null, feedPV: null, feedRatio: null,
          squarePV: null, squareRatio: null,
          searchPV: null, searchRatio: null,
          videoPV: null, videoRatio: null,
          otherPV: null, otherRatio: null,
          uvValue: null, payAmt: null, payCnt: null,
          gpm: null, avgOrderPrice: null, orderConversionRate: null,
          paidPV: null, paidRatio: null,
          paidCost: null, paidDirectGMV: null,
          paidDirectROI: null, paidOverallROI: null,
          rawData: d as unknown as Record<string, unknown>,
        })
      } catch (err) {
        logger.warn('保存快照到数据库失败', err)
      }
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
    try {
      monitorTargetDao.insertTarget(target)
    } catch (err) {
      logger.warn('保存监控目标到数据库失败', err)
    }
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
    try {
      monitorTargetDao.updateTarget(targetId, updates)
    } catch (err) {
      logger.warn('更新监控目标数据库失败', err)
    }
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
    this.dataSnapshots.delete(targetId)
    try {
      monitorTargetDao.deleteTarget(targetId)
    } catch (err) {
      logger.warn('删除监控目标数据库失败', err)
    }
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

    // 通知外部钩子（如自动启动罗盘数据采集）
    for (const hook of MonitorManager.startHooks) {
      try { hook(target) } catch (err) { logger.error('startHook 异常', err) }
    }

    try {
      monitorTargetDao.setTargetRunning(targetId, true)
    } catch (err) {
      logger.warn('更新监控状态失败', err)
    }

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
    this.dataSnapshots.delete(targetId)
    recordingManager.stopRecording(targetId)

    // 通知外部钩子（如停止罗盘数据采集）
    for (const hook of MonitorManager.stopHooks) {
      try { hook(targetId) } catch (err) { logger.error('stopHook 异常', err) }
    }

    try {
      monitorTargetDao.setTargetRunning(targetId, false)
    } catch (err) {
      logger.warn('更新监控状态失败', err)
    }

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

  /** Update check interval on all running monitors */
  updateAllIntervals(intervalSeconds: number): void {
    for (const [targetId, monitor] of this.monitors) {
      if (monitor.isRunning()) {
        monitor.updateInterval(intervalSeconds)
      }
    }
    logger.info(`已更新所有运行中监控的检测间隔: ${intervalSeconds}s`)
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
    try {
      monitorHistoryDao.updateHistoryLiveStats(historyId, stats)
    } catch (err) {
      logger.error('更新历史直播统计失败', err)
    }
    return true
  }

  getRoomData(targetId?: string): LiveRoomData[] {
    if (targetId) {
      const snapshot = this.dataSnapshots.get(targetId)
      return snapshot ? [snapshot] : []
    }
    return Array.from(this.dataSnapshots.values())
  }

  getSnapshotsForTarget(targetId: string): LiveRoomData[] {
    const snapshot = this.dataSnapshots.get(targetId)
    return snapshot ? [snapshot] : []
  }

  private trimHistory(): void {
    if (this.history.length > 1000) {
      this.history = this.history.slice(0, 1000)
    }
    try {
      monitorHistoryDao.deleteOldHistory(1000)
    } catch (err) {
      logger.warn('清理旧历史记录失败', err)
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
