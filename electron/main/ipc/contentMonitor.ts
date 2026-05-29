import { shell } from 'electron'
import { IPC_CHANNELS } from 'shared/ipcChannels'
import { typedIpcMainHandle } from '#/utils'
import { contentMonitorManager } from '#/monitor/ContentMonitorManager'
import { downloadDouyinVideo } from '#/monitor/DouyinContentFetcher'
import * as contentMonitorDao from '#/database/dao/contentMonitorDao'

export function registerContentMonitorIPC() {
  typedIpcMainHandle(
    IPC_CHANNELS.tasks.contentMonitor.getTargets,
    async () => {
      return contentMonitorManager.getAllTargets()
    },
  )

  typedIpcMainHandle(
    IPC_CHANNELS.tasks.contentMonitor.getTargetById,
    async (_, { id }: { id: string }) => {
      return contentMonitorManager.getTargetById(id)
    },
  )

  typedIpcMainHandle(
    IPC_CHANNELS.tasks.contentMonitor.addTarget,
    async (_, { platform, authorId, authorName, avatarUrl, homeUrl, checkIntervalSeconds }: {
      platform: string
      authorId: string
      authorName: string
      avatarUrl?: string
      homeUrl?: string
      checkIntervalSeconds?: number
    }) => {
      return contentMonitorManager.addTarget({ platform, authorId, authorName, avatarUrl, homeUrl, checkIntervalSeconds })
    },
  )

  typedIpcMainHandle(
    IPC_CHANNELS.tasks.contentMonitor.updateTarget,
    async (_, { id, updates }: { id: string; updates: Record<string, unknown> }) => {
      return contentMonitorManager.updateTarget(id, updates as any)
    },
  )

  typedIpcMainHandle(
    IPC_CHANNELS.tasks.contentMonitor.deleteTarget,
    async (_, { id }: { id: string }) => {
      return contentMonitorManager.removeTarget(id)
    },
  )

  typedIpcMainHandle(
    IPC_CHANNELS.tasks.contentMonitor.getRecords,
    async (_, { targetId, limit, offset }: { targetId: string; limit?: number; offset?: number }) => {
      return contentMonitorManager.getRecords(targetId, limit, offset)
    },
  )

  typedIpcMainHandle(
    IPC_CHANNELS.tasks.contentMonitor.getRecordCount,
    async (_, { targetId }: { targetId: string }) => {
      return contentMonitorManager.getRecordCount(targetId)
    },
  )

  typedIpcMainHandle(
    IPC_CHANNELS.tasks.contentMonitor.downloadRecord,
    async (_, { recordId, awemeId, authorName }: { recordId: string; awemeId: string; authorName: string }) => {
      const filePath = await downloadDouyinVideo(awemeId, authorName)
      if (filePath) {
        contentMonitorDao.markRecordDownloaded(recordId)
        return { success: true, filePath }
      }
      return { success: false }
    },
  )

  typedIpcMainHandle(
    IPC_CHANNELS.tasks.contentMonitor.openFolder,
    async (_, { filePath }: { filePath: string }) => {
      shell.openPath(filePath)
    },
  )
}
