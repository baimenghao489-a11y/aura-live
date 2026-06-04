import * as path from 'node:path'
import * as fs from 'node:fs'
import * as os from 'node:os'
import { createLogger } from '#/logger'
import { recordingManager } from '#/recording/RecordingManager'
import { recordingDao, getDb, aiProviderConfigDao } from '#/database'
import { recordingFiles } from '#/database/schema'
import { eq } from 'drizzle-orm'
import { WhisperService } from '#/services/WhisperService'
import { ffmpegService } from '#/services/FFmpegService'
import { IPC_CHANNELS } from 'shared/ipcChannels'
import { typedIpcMainHandle, decrypt } from '#/utils'

const logger = createLogger('RecordingIPC')

// In-memory transcription progress tracking
const transcribingProgress = new Map<string, { status: 'transcribing' | 'done' | 'failed'; progress: number; message: string }>()
const transcribingPromises = new Map<string, Promise<void>>()

export function registerRecordingIPC(): void {
  typedIpcMainHandle(IPC_CHANNELS.tasks.recording.start, async (_event, targetId, streamUrl, hostName, platform) => {
    logger.info(`IPC: 开始录制 ${targetId} (${hostName || '未知'})`)
    return recordingManager.startRecording(targetId, streamUrl, hostName || '未知', platform || 'douyin')
  })

  typedIpcMainHandle(IPC_CHANNELS.tasks.recording.stop, (_event, targetId) => {
    recordingManager.stopRecording(targetId)
  })

  typedIpcMainHandle(IPC_CHANNELS.tasks.recording.getTasks, () => {
    return recordingManager.getTasks()
  })

  typedIpcMainHandle(IPC_CHANNELS.tasks.recording.getFiles, () => {
    return recordingManager.getFiles()
  })

  typedIpcMainHandle(IPC_CHANNELS.tasks.recording.getConfig, () => {
    return recordingManager.getConfig()
  })

  typedIpcMainHandle(IPC_CHANNELS.tasks.recording.updateConfig, (_event, config) => {
    recordingManager.updateConfig(config)
  })

  typedIpcMainHandle(IPC_CHANNELS.tasks.recording.openFolder, () => {
    recordingManager.openFolder()
  })

  typedIpcMainHandle(IPC_CHANNELS.tasks.recording.deleteFile, async (_event, fileId) => {
    return recordingManager.deleteFile(fileId)
  })

  typedIpcMainHandle(IPC_CHANNELS.recording.getRecordingsByTarget as any, (_event: any, ...args: any[]) => {
    return recordingDao.getRecordingsByTarget(args[0])
  })

  typedIpcMainHandle(IPC_CHANNELS.recording.getRecordingFiles as any, () => {
    return recordingDao.getAllFiles()
  })

  // Get transcription for a recording file
  typedIpcMainHandle(IPC_CHANNELS.tasks.recording.getTranscription, (_, fileId: string) => {
    const db = getDb()
    const row = (db.select().from(recordingFiles).where(eq(recordingFiles.id, fileId)).get() as any)
    const transcription = row?.transcription || null
    const progress = transcribingProgress.get(fileId)
    return {
      transcription: transcription ? JSON.parse(transcription) : null,
      progress: progress || null,
    }
  })

  // Start transcribe-only task for a recording file
  typedIpcMainHandle(IPC_CHANNELS.tasks.recording.startTranscription, async (_, fileId: string) => {
    if (transcribingPromises.has(fileId)) {
      return { success: false, error: '该视频正在转录中' }
    }

    const db = getDb()
    const file = (db.select().from(recordingFiles).where(eq(recordingFiles.id, fileId)).get() as any)
    if (!file) {
      logger.warn(`转录请求: 文件ID ${fileId} 在数据库中不存在`)
      return { success: false, error: '录制文件不存在' }
    }

    const videoPath = file.filePath
    logger.info(`转录请求: ${fileId} -> ${videoPath}`)
    if (!fs.existsSync(videoPath)) {
      logger.warn(`转录请求: 视频文件不存在于磁盘: ${videoPath}`)
      return { success: false, error: '视频文件不存在' }
    }

    // Check if transcription already exists
    if (file.transcription) {
      return { success: false, error: '该视频已转录' }
    }

    transcribingProgress.set(fileId, { status: 'transcribing', progress: 0, message: '初始化...' })

    const promise = (async () => {
      try {
        // 0. Check if video has an audio stream
        const hasAudio = await ffmpegService.hasAudioStream(videoPath)
        if (!hasAudio) {
          logger.warn(`[转录] 视频没有音频流: ${videoPath}`)
          transcribingProgress.set(fileId, { status: 'done', progress: 100, message: '转录跳过：视频没有音频流' })
          return
        }
        // 1. Extract audio
        const tempDir = path.join(os.tmpdir(), 'oba-whisper-tmp')
        fs.mkdirSync(tempDir, { recursive: true })
        transcribingProgress.set(fileId, { status: 'transcribing', progress: 10, message: '正在提取音频...' })
        logger.info(`[转录] 开始提取音频: ${videoPath} -> ${tempDir}`)

        const audioPath = await ffmpegService.extractAudio(videoPath, tempDir)
        logger.info(`[转录] 音频提取完成: ${audioPath}`)

        // 2. Read ASR config from user settings
        const asrDbConfig = aiProviderConfigDao.getConfigByType('asr')
        const asrMode = asrDbConfig?.provider === 'custom' || !asrDbConfig ? 'local' : 'api'
        const whisperConfig = asrMode === 'local'
          ? {
              mode: 'local' as const,
              localModelSize: (asrDbConfig?.model && ['tiny', 'base', 'small', 'medium', 'large'].includes(asrDbConfig.model)
                ? asrDbConfig.model
                : 'small') as 'tiny' | 'base' | 'small' | 'medium' | 'large',
            }
          : {
              mode: 'api' as const,
              apiKey: asrDbConfig?.apiKeyEncrypted ? decrypt(asrDbConfig.apiKeyEncrypted) : process.env.OPENAI_API_KEY || '',
              apiBaseURL: asrDbConfig?.baseUrl || undefined,
              apiModel: asrDbConfig?.model || 'whisper-1',
            }

        // 3. Transcribe
        transcribingProgress.set(fileId, { status: 'transcribing', progress: 20, message: '正在语音转文字（Whisper）...' })
        logger.info(`[转录] 创建 WhisperService: mode=${asrMode}, model=${JSON.stringify(whisperConfig)}`)

        const whisperService = new WhisperService(whisperConfig)
        whisperService.setOnProgress((message, progress) => {
          const mapped = 20 + Math.round(progress * 0.7)
          transcribingProgress.set(fileId, { status: 'transcribing', progress: mapped, message })
        })

        const result = await whisperService.transcribe(audioPath)

        // 3. Save to database
        const transcriptionJson = JSON.stringify(result)
        db.update(recordingFiles).set({ transcription: transcriptionJson }).where(eq(recordingFiles.id, fileId)).run()

        transcribingProgress.set(fileId, { status: 'done', progress: 100, message: `转录完成: ${result.segments.length} 段` })

        // Clean up temp files after a delay
        setTimeout(() => {
          try { fs.unlinkSync(audioPath) } catch {}
        }, 60000)

        logger.info(`转录完成: ${file.filePath} -> ${result.segments.length} 段`)
      } catch (err: any) {
        logger.error(`转录失败: ${err.message}`, err.stack)
        transcribingProgress.set(fileId, { status: 'failed', progress: 0, message: err.message || '未知错误' })
      }
    })()

    transcribingPromises.set(fileId, promise)
    promise.finally(() => {
      transcribingPromises.delete(fileId)
    })

    return { success: true }
  })

  // Get transcription progress for a file
  typedIpcMainHandle(IPC_CHANNELS.tasks.recording.getTranscriptionProgress, (_, fileId: string) => {
    return transcribingProgress.get(fileId) || null
  })

  // Sync files from disk (scan output directory for orphaned files)
  typedIpcMainHandle(IPC_CHANNELS.tasks.recording.syncFiles, () => {
    const count = recordingManager.scanOutputDirectory()
    return { synced: true, imported: count }
  })
}
