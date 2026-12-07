import { IPC_CHANNELS } from 'shared/ipcChannels'
import { typedIpcMainHandle, decrypt } from '#/utils'
import { clipService } from '#/services/ClipService'
import { videoClipDao, aiProviderConfigDao, recordingDao } from '#/database'
import * as fs from 'node:fs'
import { createLogger } from '#/logger'

const logger = createLogger('ClipIPC')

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

export function registerClipIPC(): void {
  typedIpcMainHandle(
    IPC_CHANNELS.tasks.clip.generate,
    async (_, input: {
      recordingFileId: string
      historyId?: string
      highlightMoments?: any[]
    }) => {
      try {
        const aiConfig = getAiConfig()
        return await clipService.generateClip({ ...input, aiConfig })
      } catch (error) {
        const msg = error instanceof Error ? error.message : String(error)
        logger.error('切片生成失败', error)
        return { success: false, error: msg }
      }
    },
  )

  typedIpcMainHandle(
    IPC_CHANNELS.tasks.clip.batchGenerate,
    async (_, input: {
      recordingFileId: string
      historyId?: string
    }) => {
      try {
        const aiConfig = getAiConfig()
        return await clipService.batchGenerate({ ...input, aiConfig })
      } catch (error) {
        const msg = error instanceof Error ? error.message : String(error)
        logger.error('批量切片生成失败', error)
        return { success: false, error: msg }
      }
    },
  )

  typedIpcMainHandle(IPC_CHANNELS.tasks.clip.getClips, async () => {
    return videoClipDao.getAllClips()
  })

  typedIpcMainHandle(
    IPC_CHANNELS.tasks.clip.getClipById,
    async (_, clipId: string) => {
      return videoClipDao.getClipById(clipId)
    },
  )

  typedIpcMainHandle(
    IPC_CHANNELS.tasks.clip.getClipsByRecordingFileId,
    async (_, recordingFileId: string) => {
      return videoClipDao.getClipsByRecordingFileId(recordingFileId)
    },
  )

  typedIpcMainHandle(
    IPC_CHANNELS.tasks.clip.getClipsByHistoryId,
    async (_, historyId: string) => {
      return videoClipDao.getClipsByHistoryId(historyId)
    },
  )

  typedIpcMainHandle(
    IPC_CHANNELS.tasks.clip.updateClip,
    async (_, clipId: string, updates: { aiTitle?: string; aiDescription?: string; aiTags?: string; coverPath?: string }) => {
      return videoClipDao.updateClip(clipId, updates)
    },
  )

  typedIpcMainHandle(
    IPC_CHANNELS.tasks.clip.deleteClip,
    async (_, clipId: string) => {
      const clip = videoClipDao.getClipById(clipId)
      if (clip?.videoPath && fs.existsSync(clip.videoPath)) {
        try { fs.unlinkSync(clip.videoPath) } catch {}
      }
      if (clip?.coverPath && fs.existsSync(clip.coverPath)) {
        try { fs.unlinkSync(clip.coverPath) } catch {}
      }
      return videoClipDao.deleteClip(clipId)
    },
  )

  typedIpcMainHandle(
    IPC_CHANNELS.tasks.clip.regenerateTitle,
    async (_, clipId: string) => {
      try {
        const aiConfig = getAiConfig()
        return await clipService.regenerateTitle(clipId, aiConfig)
      } catch (error) {
        const msg = error instanceof Error ? error.message : String(error)
        return { success: false, error: msg }
      }
    },
  )
}
