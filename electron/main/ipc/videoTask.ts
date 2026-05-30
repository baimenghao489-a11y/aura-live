import { createLogger } from '#/logger'
import { videoTaskDao, recordingDao, aiProviderConfigDao } from '#/database'
import { IPC_CHANNELS } from 'shared/ipcChannels'
import { typedIpcMainHandle, decrypt } from '#/utils'
import windowManager from '#/windowManager'
import { ReviewGenerator } from '#/review/ReviewGenerator'
import { VideoAnalysisService } from '#/services/VideoAnalysisService'
import * as fs from 'node:fs'

const logger = createLogger('VideoTaskIPC')

function getAiConfig() {
  const chatConfig = aiProviderConfigDao.getConfigByType('chat')
  if (!chatConfig) {
    throw new Error('未找到 AI 配置，请先在 AI 对话设置中配置 API Key')
  }
  const apiKey = decrypt(chatConfig.apiKeyEncrypted)
  return {
    apiKey,
    provider: chatConfig.provider,
    model: chatConfig.model,
    customBaseURL: chatConfig.baseUrl || undefined,
  }
}

function pushTaskStatus(task: any): void {
  windowManager.send(IPC_CHANNELS.tasks.videoTask.taskStatus, task)
}

export function registerVideoTaskIPC(): void {
  typedIpcMainHandle(
    IPC_CHANNELS.tasks.videoTask.getByFileId,
    async (_event, fileId: string) => {
      return videoTaskDao.getTasksByFileId(fileId)
    },
  )

  typedIpcMainHandle(
    IPC_CHANNELS.tasks.videoTask.create,
    async (_event, input: {
      recordingId: string
      fileId?: string
      historyId?: string
      targetId?: string
      mode: 'data_only' | 'video_full'
    }) => {
      logger.info(`创建视频分析任务: recording=${input.recordingId}, mode=${input.mode}`)
      const task = videoTaskDao.insertTask({
        recordingId: input.recordingId,
        fileId: input.fileId || null,
        historyId: input.historyId || null,
        targetId: input.targetId || null,
        mode: input.mode,
        status: 'pending',
      })
      pushTaskStatus(task)

      try {
        const aiConfig = getAiConfig()

        if (input.mode === 'data_only') {
          await runDataOnlyReview(task, aiConfig)
        } else {
          await runVideoFullAnalysis(task, aiConfig)
        }
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err)
        logger.error(`分析任务执行失败: ${task.id}`, msg)
        videoTaskDao.updateTaskStatus(task.id, { status: 'failed', errorMessage: msg, completedAt: Date.now() })
        const failed = videoTaskDao.getTaskById(task.id)
        if (failed) pushTaskStatus(failed)
      }

      return videoTaskDao.getTaskById(task.id)
    },
  )

  typedIpcMainHandle(IPC_CHANNELS.tasks.videoTask.getAll, async () => {
    return videoTaskDao.getAllTasks(100)
  })

  typedIpcMainHandle(
    IPC_CHANNELS.tasks.videoTask.getByRecordingId,
    async (_event, recordingId: string) => {
      return videoTaskDao.getTasksByRecordingId(recordingId)
    },
  )

  typedIpcMainHandle(
    IPC_CHANNELS.tasks.videoTask.getByHistoryId,
    async (_event, historyId: string) => {
      return videoTaskDao.getTasksByHistoryId(historyId)
    },
  )

  typedIpcMainHandle(
    IPC_CHANNELS.tasks.videoTask.delete,
    async (_event, taskId: string) => {
      return videoTaskDao.deleteTask(taskId)
    },
  )
}

async function runDataOnlyReview(task: any, aiConfig: any): Promise<void> {
  videoTaskDao.updateTaskStatus(task.id, { status: 'processing', progress: 10, startedAt: Date.now() })

  const historyId = task.historyId || task.recordingId
  if (!historyId) {
    throw new Error('缺少 historyId，无法进行数据复盘')
  }

  const reviewResult = await new ReviewGenerator(aiConfig).generate(historyId)
  if (!reviewResult.success) {
    throw new Error(reviewResult.error || '数据复盘生成失败')
  }

  videoTaskDao.updateTaskStatus(task.id, {
    status: 'done',
    progress: 100,
    reviewId: reviewResult.review?.id || null,
    completedAt: Date.now(),
  })
  const updated = videoTaskDao.getTaskById(task.id)
  if (updated) pushTaskStatus(updated)
}

async function runVideoFullAnalysis(task: any, aiConfig: any): Promise<void> {
  videoTaskDao.updateTaskStatus(task.id, { status: 'processing', progress: 5, startedAt: Date.now() })
  pushTaskStatus({ ...task, status: 'processing', progress: 5 })

  const recordingId = task.recordingId
  const historyId = task.historyId

  if (!recordingId) {
    throw new Error('缺少 recordingId，无法进行视频分析')
  }

  const files = recordingDao.getAllFiles()
  const file = files.find((f: any) => f.id === recordingId)
  if (!file || !file.filePath) {
    throw new Error(`未找到录制文件: ${recordingId}`)
  }

  const videoPath = file.filePath
  if (!fs.existsSync(videoPath)) {
    throw new Error(`视频文件不存在: ${videoPath}`)
  }

  const effectiveHistoryId = historyId || recordingId

  const visionDbConfig = aiProviderConfigDao.getConfigByType('vision')
  const asrDbConfig = aiProviderConfigDao.getConfigByType('asr')

  const visionConfig = {
    apiKey: aiConfig.apiKey,
    baseURL: visionDbConfig?.baseUrl || aiConfig.customBaseURL || 'https://ark.cn-beijing.volces.com/api/v3',
    model: visionDbConfig?.model || 'doubao-vision-pro-32k',
  }

  const asrMode = asrDbConfig?.provider === 'custom' || !asrDbConfig ? 'local' : 'api'
  const whisperConfig = {
    mode: asrMode as 'local' | 'api',
    localModelSize: 'small' as const,
    apiKey: aiConfig.apiKey,
    apiBaseURL: asrDbConfig?.baseUrl || undefined,
    apiModel: asrDbConfig?.model || 'whisper-1',
  }

  const analysisService = new VideoAnalysisService({
    reviewAi: aiConfig,
    whisper: whisperConfig,
    vision: visionConfig,
  })

  analysisService.setProgressCallback(async (progress) => {
    videoTaskDao.updateTaskStatus(task.id, {
      progress: progress.progress,
      status: progress.step === 'failed' ? 'failed' : 'processing',
      errorMessage: progress.step === 'failed' ? progress.message : undefined,
    })
    const updated = videoTaskDao.getTaskById(task.id)
    if (updated) pushTaskStatus(updated)
  })

  const result = await analysisService.analyzeVideo(task.id, videoPath, effectiveHistoryId)

  if (!result.success) {
    throw new Error(result.error || '视频分析失败')
  }
}
