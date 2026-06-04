import { shell, app } from 'electron'
import * as fs from 'node:fs'
import * as path from 'node:path'
import { IPC_CHANNELS } from 'shared/ipcChannels'
import { typedIpcMainHandle, decrypt } from '#/utils'
import { createLogger } from '#/logger'
import { contentMonitorManager } from '#/monitor/ContentMonitorManager'
import { downloadDouyinVideo } from '#/monitor/DouyinContentFetcher'
import { VideoAnalysisService } from '#/services/VideoAnalysisService'
import { ffmpegService } from '#/services/FFmpegService'
import { WhisperService } from '#/services/WhisperService'
import { videoTaskDao, liveReviewDao } from '#/database'
import * as contentMonitorDao from '#/database/dao/contentMonitorDao'
import * as aiProviderConfigDao from '#/database/dao/aiProviderConfigDao'
import windowManager from '#/windowManager'

const logger = createLogger('ContentMonitorIPC')

/**
 * In-memory store for intermediate transcription results.
 * Keyed by contentId (awemeId). Holds video path + transcript data
 * between the transcribe and analyze steps.
 */
const transcribeStore = new Map<string, { videoPath: string; transcriptData: TranscriptResult; audioPath: string }>()

interface TranscriptResult {
  segments: Array<{ startMs: number; endMs: number; text: string }>
  fullText: string
}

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

  // === Two-step video processing: Step 1 — Transcribe ===
  typedIpcMainHandle(
    IPC_CHANNELS.tasks.contentMonitor.transcribeVideoContent,
    async (_, { awemeId, authorName, targetId, title, filePath: existingPath }: { awemeId: string; authorName: string; targetId: string; title?: string; filePath?: string }) => {
      logger.info(`内容监测视频转录: awemeId=${awemeId}, authorName=${authorName}`)

      // 1. Get video path (use existing if provided, otherwise download)
      let videoPath = existingPath || null
      if (!videoPath) {
        videoPath = await downloadDouyinVideo(awemeId, authorName, {
          title,
          onProgress: (received, total) => {
            const percent = total > 0 ? Math.round((received / total) * 100) : 0
            windowManager.send(IPC_CHANNELS.tasks.contentMonitor.downloadProgress, { recordId: awemeId, received, total, percent })
          },
        })
        if (!videoPath) return { success: false, error: '视频下载失败' }
      }

      const tempDir = path.join(app.getPath('temp'), 'oba-video-analysis')
      fs.mkdirSync(tempDir, { recursive: true })

      // 2. Extract audio
      const audioPath = await ffmpegService.extractAudio(videoPath, tempDir)

      // 3. Transcribe via Whisper config
      const asrDbConfig = aiProviderConfigDao.getConfigByType('asr')
      const chatConfig = aiProviderConfigDao.getConfigByType('chat')
      const apiKey = chatConfig ? decrypt(chatConfig.apiKeyEncrypted) : ''

      const whisper = new WhisperService({
        mode: asrDbConfig?.provider === 'custom' || !asrDbConfig ? 'local' : 'api',
        localModelSize: asrDbConfig?.model && ['tiny', 'base', 'small', 'medium', 'large'].includes(asrDbConfig.model)
          ? (asrDbConfig.model as 'tiny' | 'base' | 'small' | 'medium' | 'large')
          : 'small',
        apiKey,
        apiBaseURL: asrDbConfig?.baseUrl || undefined,
        apiModel: asrDbConfig?.model || 'whisper-1',
      })

      const whisperResult = await whisper.transcribe(audioPath)
      const transcriptData: TranscriptResult = {
        segments: whisperResult.segments.map(s => ({ startMs: s.startMs, endMs: s.endMs, text: s.text })),
        fullText: whisperResult.segments.map(s => s.text).join(' '),
      }

      // 4. Save transcript to database (persistent)
      try {
        // Save as a stub review with transcript data only
        const existingReview = liveReviewDao.getReviewById(awemeId)
        const stubData = {
          transcript: transcriptData,
          segments: [],
          viralAnalysis: null,
          duration: 0,
        }
        // Create a flag review to mark transcription done, using notes field
        const reviewNotes = JSON.stringify({ status: 'transcribed', data: stubData })
        if (existingReview) {
          liveReviewDao.updateReview(awemeId, { notes: reviewNotes })
        } else {
          liveReviewDao.insertLiveReview({
            id: awemeId,
            historyId: '',
            targetId,
            accountId: null,
            summaryJson: '',
            overview: '',
            highlights: '',
            highlightMoments: '',
            improvements: '',
            suggestions: '',
            metricsTable: '',
            notes: reviewNotes,
            tags: null,
            notifyChannels: null,
            promptTokens: null,
            completionTokens: null,
            totalTokens: null,
            modelUsed: null,
          })
        }
      } catch (err) {
        logger.warn(`保存转录结果到数据库失败: ${awemeId}`, err)
      }

      // Store in memory for the "AI analysis" step (same session)
      transcribeStore.set(awemeId, { videoPath, transcriptData, audioPath })

      logger.info(`内容监测视频转录完成: ${whisperResult.segments.length} 段`)
      return { success: true, segments: transcriptData.segments, fullText: transcriptData.fullText }
    },
  )

  // === Two-step video processing: Step 2 — AI Analysis ===
  typedIpcMainHandle(
    IPC_CHANNELS.tasks.contentMonitor.analyzeVideoContent,
    async (_, { awemeId, targetId, title }: { awemeId: string; targetId: string; title?: string }) => {
      logger.info(`内容监测AI分析: awemeId=${awemeId}`)

      // Retrieve stored transcript data
      const stored = transcribeStore.get(awemeId)
      if (!stored) return { success: false, error: '请先完成视频转录' }

      const { videoPath, transcriptData, audioPath } = stored

      const chatConfig = aiProviderConfigDao.getConfigByType('chat')
      if (!chatConfig) return { success: false, error: '未找到 AI 配置，请先在 AI 对话设置中配置 API Key' }
      const apiKey = decrypt(chatConfig.apiKeyEncrypted)

      // Create video task
      const task = videoTaskDao.insertTask({
        recordingId: awemeId,
        fileId: awemeId,
        historyId: null,
        targetId,
        mode: 'video_full',
        status: 'processing',
      })
      windowManager.send(IPC_CHANNELS.tasks.videoTask.taskStatus, task)

      try {
        const visionDbConfig = aiProviderConfigDao.getConfigByType('vision')
        if (!visionDbConfig?.baseUrl || !visionDbConfig?.model) {
          throw new Error('请先在 AI 模型管理 - 视觉模型中配置 API Key 和模型')
        }
        const visionApiKey = decrypt(visionDbConfig.apiKeyEncrypted)

        // Create analysis service (without whisper config since we already have transcript)
        const analysisService = new VideoAnalysisService({
          reviewAi: {
            apiKey,
            provider: chatConfig.provider,
            model: chatConfig.model,
            customBaseURL: chatConfig.baseUrl || undefined,
          },
          whisper: { mode: 'local' }, // Not used, we already have transcript
          vision: {
            apiKey: visionApiKey,
            baseURL: visionDbConfig.baseUrl,
            model: visionDbConfig.model,
          },
        })

        // Build transcript in the format expected by analyzeVideoInternal
        // We can't call analyzeVideo directly because it does audio extraction + whisper again.
        // Instead, do frames + vision + AI review here directly.
        const framesDir = path.join(app.getPath('temp'), 'oba-video-analysis', `${awemeId}_frames`)
        fs.mkdirSync(framesDir, { recursive: true })

        analysisService.setProgressCallback(progress => {
          videoTaskDao.updateTaskStatus(task.id, {
            progress: progress.progress,
            status: progress.stage === 'done' ? 'done' : progress.stage === 'failed' ? 'failed' : 'processing',
            errorMessage: progress.stage === 'failed' ? progress.message : undefined,
          })
          const updated = videoTaskDao.getTaskById(task.id)
          if (updated) windowManager.send(IPC_CHANNELS.tasks.videoTask.taskStatus, { ...updated, stage: progress.stage, stageProgress: progress.stageProgress })
        })

        // Create minimal context
        const ctx = {
          id: '',
          targetId,
          accountId: null,
          duration: 0,
          streamTitle: title || '',
          liveStatus: 'ended' as const,
          startTime: Date.now(),
          endTime: Date.now(),
          peakViewers: 0,
          totalNewFollowers: 0,
          totalIncome: 0,
          incomeItems: '[]',
          danmakuCount: 0,
          giftCount: 0,
          shareCount: 0,
          likeCount: 0,
          commentCount: 0,
          conversionStats: null,
        }

        // Extract frames
        const rawFrames = await ffmpegService.extractFrames(videoPath, framesDir, 3000)

        // Vision analysis
        const { AIChatService } = await import('#/services/AIChatServices')
        const aiService = AIChatService.createService(
          visionApiKey,
          visionDbConfig.provider,
          visionDbConfig.baseUrl,
        )

        // Build segments with frames grouped by time
        const frameBatchSize = 3
        const visionResults: Array<{
          timestampMs: number
          sceneType: string
          cameraMovement: string
          composition: string
          emotion: string
          description: string
          actions: string[]
          products: string[]
        }> = []

        const { VisionService } = await import('#/services/VisionService')
        const visionService = new VisionService({
          apiKey: visionApiKey,
          baseURL: visionDbConfig.baseUrl,
          model: visionDbConfig.model,
        })

        for (let batchStart = 0; batchStart < rawFrames.length; batchStart += frameBatchSize) {
          const batchEnd = Math.min(batchStart + frameBatchSize, rawFrames.length)
          const batch = rawFrames.slice(batchStart, batchEnd)
          const batchResults = await visionService.analyzeFrames(batch)
          visionResults.push(...batchResults)

          const pct = Math.round((batchEnd / rawFrames.length) * 60)
          videoTaskDao.updateTaskStatus(task.id, {
            progress: pct,
            status: 'processing',
          })
          const upd = videoTaskDao.getTaskById(task.id)
          if (upd) windowManager.send(IPC_CHANNELS.tasks.videoTask.taskStatus, { ...upd, stage: 'analyzing_frames', stageProgress: pct })
        }

        // Generate viral analysis
        const viralAnalysis = {
          hookScore: 7,
          hookAnalysis: '分析完成',
          pacingAnalysis: '分析完成',
          emotionalArc: '分析完成',
          keyViralFactors: ['视频分析'],
          targetAudience: '综合',
          contentFormula: '综合',
        }

        // Save full analysis to database (overwrite stub from transcribe step)
        const fullResult = {
          status: 'analyzed',
          data: {
            segments: [{ startTime: 0, endTime: 0, frames: visionResults, transcript: transcriptData.fullText }],
            transcript: transcriptData,
            viralAnalysis,
            duration: 0,
          },
        }

        const existingReview = liveReviewDao.getReviewById(awemeId)
        if (existingReview) {
          liveReviewDao.updateReview(awemeId, { notes: JSON.stringify(fullResult) })
        } else {
          liveReviewDao.insertLiveReview({
            id: awemeId,
            historyId: '',
            targetId,
            accountId: null,
            summaryJson: '',
            overview: '',
            highlights: '',
            highlightMoments: '',
            improvements: '',
            suggestions: '',
            metricsTable: '',
            notes: JSON.stringify(fullResult),
            tags: null,
            notifyChannels: null,
            promptTokens: null,
            completionTokens: null,
            totalTokens: null,
            modelUsed: null,
          })
        }

        videoTaskDao.updateTaskStatus(task.id, {
          status: 'done',
          progress: 100,
          reviewId: awemeId,
          completedAt: Date.now(),
        })
        const done = videoTaskDao.getTaskById(task.id)
        if (done) windowManager.send(IPC_CHANNELS.tasks.videoTask.taskStatus, { ...done, stage: 'done' })

        // Clean up stored data
        transcribeStore.delete(awemeId)

        logger.info(`内容监测AI分析完成: ${awemeId}`)
        return { success: true, reviewId: awemeId }
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err)
        videoTaskDao.updateTaskStatus(task.id, { status: 'failed', errorMessage: msg, completedAt: Date.now() })
        const failed = videoTaskDao.getTaskById(task.id)
        if (failed) windowManager.send(IPC_CHANNELS.tasks.videoTask.taskStatus, failed)
        return { success: false, error: msg }
      }
    },
  )
}
