import { createLogger } from '#/logger'
import { monitorManager } from '#/monitor/MonitorManager'
import { IPC_CHANNELS } from 'shared/ipcChannels'
import { typedIpcMainHandle } from '#/utils'
import { exportMonitorHistoryExcel } from '#/services/ExcelExportService'
import { HotLiveDiscovery } from '#/monitor/HotLiveDiscovery'

const logger = createLogger('MonitorIPC')

export function registerMonitorIPC(): void {
  typedIpcMainHandle(IPC_CHANNELS.tasks.monitor.addTarget, (_event, target) => {
    monitorManager.addTarget(target)
    const result = monitorManager.startMonitor(target.id)
    if (result.ok) {
      logger.info(`IPC: 添加并启动监控 [${target.hostName}]`)
    }
    return result
  })

  typedIpcMainHandle(IPC_CHANNELS.tasks.monitor.removeTarget, (_event, targetId) => {
    monitorManager.removeTarget(targetId)
  })

  typedIpcMainHandle(IPC_CHANNELS.tasks.monitor.getTargets, () => {
    return monitorManager.getTargets()
  })

  typedIpcMainHandle(IPC_CHANNELS.tasks.monitor.startMonitor, (_event, targetId) => {
    return monitorManager.startMonitor(targetId)
  })

  typedIpcMainHandle(IPC_CHANNELS.tasks.monitor.stopMonitor, (_event, targetId) => {
    return monitorManager.stopMonitor(targetId)
  })

  typedIpcMainHandle(IPC_CHANNELS.tasks.monitor.updateTarget, (_event, targetId, updates) => {
    return monitorManager.updateTarget(targetId, updates)
  })

  typedIpcMainHandle(IPC_CHANNELS.tasks.monitor.getStatus, (_event, targetId) => {
    return monitorManager.getStatus(targetId) as LiveMonitorEvent | null
  })

  typedIpcMainHandle(IPC_CHANNELS.tasks.monitor.getHistory, (_event, targetId) => {
    return monitorManager.getHistory(targetId)
  })

  typedIpcMainHandle(IPC_CHANNELS.tasks.monitor.getRoomData, (_event, targetId) => {
    return monitorManager.getRoomData(targetId)
  })

  typedIpcMainHandle(IPC_CHANNELS.tasks.monitor.updateHistoryLiveStats, (_event, historyId, stats) => {
    return monitorManager.updateHistoryLiveStats(historyId, stats)
  })

  typedIpcMainHandle(IPC_CHANNELS.tasks.monitor.exportExcel, async (_event, params) => {
    return await exportMonitorHistoryExcel(params.historyId)
  })

  typedIpcMainHandle(IPC_CHANNELS.tasks.monitor.discoverHot, async (_event, platform?: string) => {
    try {
      return await HotLiveDiscovery.discover(platform)
    } catch (error) {
      const msg = error instanceof Error ? error.message : String(error)
      logger.error('热门直播间发现失败', error)
      return []
    }
  })
}
