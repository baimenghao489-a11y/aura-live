import { shell } from 'electron'
import { IPC_CHANNELS } from 'shared/ipcChannels'
import { typedIpcMainHandle, decrypt } from '#/utils'
import { createLogger } from '#/logger'
import { contentMonitorManager } from '#/monitor/ContentMonitorManager'
import { downloadDouyinVideo } from '#/monitor/DouyinContentFetcher'
import { VideoAnalysisService } from '#/services/VideoAnalysisService'
import { videoTaskDao } from '#/database'
import * as contentMonitorDao from '#/database/dao/contentMonitorDao'
import * as aiProviderConfigDao from '#/database/dao/aiProviderConfigDao'
import windowManager from '#/windowManager'

const logger = createLogger('ContentMonitorIPC')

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
    async (_, { recordId, awemeId, authorName, title }: { recordId: string; awemeId: string; authorName: string; title?: string }) => {
      const filePath = await downloadDouyinVideo(awemeId, authorName, {
        title,
        onProgress: (received, total) => {
          const percent = total > 0 ? Math.round((received / total) * 100) : 0
          windowManager.send(IPC_CHANNELS.tasks.contentMonitor.downloadProgress, { recordId: awemeId, received, total, percent })
        },
      })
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

  typedIpcMainHandle(
    IPC_CHANNELS.tasks.contentMonitor.startVideoAnalysis,
    async (_, { awemeId, authorName, targetId, title }: { awemeId: string; authorName: string; targetId: string; title?: string }) => {
      logger.info(`内容监测视频分析: awemeId=${awemeId}, authorName=${authorName}`)

      const videoPath = await downloadDouyinVideo(awemeId, authorName, {
        title,
        onProgress: (received, total) => {
          const percent = total > 0 ? Math.round((received / total) * 100) : 0
          windowManager.send(IPC_CHANNELS.tasks.contentMonitor.downloadProgress, { recordId: awemeId, received, total, percent })
        },
      })
      if (!videoPath) {
        return { success: false, error: '视频下载失败' }
      }

      const chatConfig = aiProviderConfigDao.getConfigByType('chat')
      if (!chatConfig) {
        return { success: false, error: '未找到 AI 配置，请先在 AI 对话设置中配置 API Key' }
      }

      const apiKey = decrypt(chatConfig.apiKeyEncrypted)

      const task = videoTaskDao.insertTask({
        recordingId: awemeId,
        fileId: awemeId,
        historyId: null,
        targetId,
        mode: 'video_full',
        status: 'pending',
      })
      windowManager.send(IPC_CHANNELS.tasks.videoTask.taskStatus, task)

      const visionDbConfig = aiProviderConfigDao.getConfigByType('vision')
      const asrDbConfig = aiProviderConfigDao.getConfigByType('asr')

      if (!visionDbConfig?.baseUrl || !visionDbConfig?.model) {
        logger.error('未配置视觉分析模型，视频分析需要视觉模型支持')
        videoTaskDao.updateTaskStatus(task.id, {
          status: 'failed',
          errorMessage: '请先在 AI 模型管理 - 视觉模型中配置 API Key 和模型',
          completedAt: Date.now(),
        })
        const failed = videoTaskDao.getTaskById(task.id)
        if (failed) windowManager.send(IPC_CHANNELS.tasks.videoTask.taskStatus, failed)
        videoTaskDao.deleteTask(task.id)
        return { success: false, error: '未配置视觉分析模型，请先在 AI 模型管理中配置视觉模型' }
      }

      const visionApiKey = decrypt(visionDbConfig.apiKeyEncrypted)
      const visionBaseUrl = visionDbConfig.baseUrl
      const visionModel = visionDbConfig.model

      const analysisService = new VideoAnalysisService({
        reviewAi: {
          apiKey,
          provider: chatConfig.provider,
          model: chatConfig.model,
          customBaseURL: chatConfig.baseUrl || undefined,
        },
        whisper: {
          mode: asrDbConfig?.provider === 'custom' || !asrDbConfig ? 'local' : 'api',
          localModelSize: asrDbConfig?.model && ['tiny', 'base', 'small', 'medium', 'large'].includes(asrDbConfig.model)
            ? (asrDbConfig.model as 'tiny' | 'base' | 'small' | 'medium' | 'large')
            : 'small',
          apiKey,
          apiBaseURL: asrDbConfig?.baseUrl || undefined,
          apiModel: asrDbConfig?.model || 'whisper-1',
        },
        vision: {
          apiKey: visionApiKey,
          baseURL: visionBaseUrl,
          model: visionModel,
        },
      })

      analysisService.setProgressCallback(progress => {
        videoTaskDao.updateTaskStatus(task.id, {
          progress: progress.progress,
          status: progress.stage === 'done' ? 'done' : progress.stage === 'failed' ? 'failed' : 'processing',
          errorMessage: progress.stage === 'failed' ? progress.message : undefined,
        })
        const updated = videoTaskDao.getTaskById(task.id)
        if (updated) windowManager.send(IPC_CHANNELS.tasks.videoTask.taskStatus, { ...updated, stage: progress.stage, stageProgress: progress.stageProgress })
      })

      analysisService.analyzeVideo(task.id, videoPath, '', targetId).then(result => {
        if (!result.success) {
          logger.error(`内容监测视频分析失败: ${awemeId}`, result.error)
          videoTaskDao.updateTaskStatus(task.id, {
            status: 'failed',
            errorMessage: result.error || '分析失败',
            completedAt: Date.now(),
          })
          const failed = videoTaskDao.getTaskById(task.id)
          if (failed) windowManager.send(IPC_CHANNELS.tasks.videoTask.taskStatus, failed)
        }
      }).catch(err => {
        logger.error(`内容监测视频分析异常: ${awemeId}`, err)
        videoTaskDao.updateTaskStatus(task.id, {
          status: 'failed',
          errorMessage: err instanceof Error ? err.message : String(err),
          completedAt: Date.now(),
        })
        const failed = videoTaskDao.getTaskById(task.id)
        if (failed) windowManager.send(IPC_CHANNELS.tasks.videoTask.taskStatus, failed)
      })

      return { success: true, task: videoTaskDao.getTaskById(task.id) }
    },
  )
}
