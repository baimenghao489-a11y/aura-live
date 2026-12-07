import * as path from 'node:path'
import * as fs from 'node:fs'
import { createLogger } from '#/logger'
import { ffmpegService } from './FFmpegService'
import { AIChatService } from './AIChatServices'
import { videoClipDao, monitorHistoryDao, recordingDao } from '#/database'
import { findHighlights } from '#/review/Highlighter'
import type { VideoClipData } from '#/database/dao/videoClipDao'

const logger = createLogger('ClipService')

export interface ClipGenerateInput {
  recordingFileId: string
  historyId?: string
  highlightMoments?: any[] // 自定义高光列表，不传则自动检测
  aiConfig: {
    apiKey: string
    provider: string
    model: string
    customBaseURL?: string
  }
}

export interface ClipGenerateResult {
  success: boolean
  clips?: VideoClipData[]
  error?: string
}

export interface BatchClipInput {
  recordingFileId: string
  historyId?: string
  aiConfig: ClipGenerateInput['aiConfig']
}

export class ClipService {
  async generateClip(input: ClipGenerateInput): Promise<ClipGenerateResult> {
    const { recordingFileId, historyId, highlightMoments, aiConfig } = input

    // 查找录制文件
    const files = recordingDao.getAllFiles()
    const file = files.find(f => f.id === recordingFileId)
    if (!file || !file.filePath) {
      return { success: false, error: `录制文件不存在: ${recordingFileId}` }
    }
    if (!fs.existsSync(file.filePath)) {
      return { success: false, error: `视频文件不存在: ${file.filePath}` }
    }

    const videoPath = file.filePath
    const videoDir = path.dirname(videoPath)
    const clipDir = path.join(videoDir, 'clips')
    fs.mkdirSync(clipDir, { recursive: true })

    // 获取高光时刻
    let moments = highlightMoments
    if (!moments || moments.length === 0) {
      moments = await this.detectHighlights(historyId, recordingFileId)
    }

    if (moments.length === 0) {
      return { success: false, error: '未检测到高光时刻，无法生成切片' }
    }

    const aiService = AIChatService.createService(aiConfig.apiKey, aiConfig.provider, aiConfig.customBaseURL)
    const clips: VideoClipData[] = []

    for (let i = 0; i < moments.length; i++) {
      const moment = moments[i]
      const startMs = moment.recordingOffset ?? moment.startMs
      const durationMs = (moment.duration || 60) * 1000
      const clipName = `clip_${i + 1}_${startMs}ms`

      try {
        // 1. FFmpeg 裁剪视频片段
        logger.info(`切片 ${i + 1}/${moments.length}: ${clipName}`)
        const clipVideoPath = await ffmpegService.cutClip(
          videoPath,
          clipDir,
          startMs,
          durationMs,
          clipName,
        )

        // 2. 提取封面帧（取片段中间帧）
        const coverName = `${clipName}_cover`
        const coverDir = path.join(clipDir, 'covers')
        fs.mkdirSync(coverDir, { recursive: true })
        let coverPath: string | null = null
        try {
          const frames = await ffmpegService.extractFrames(clipVideoPath, coverDir, Math.round(durationMs))
          if (frames.length > 0) {
            coverPath = frames[Math.floor(frames.length / 2)].filePath
          }
        } catch (err) {
          logger.warn(`封面提取失败: ${clipName}`, err)
        }

        // 3. AI 生成标题/简介/标签
        let aiTitle = moment.title || `高光片段 ${i + 1}`
        let aiDescription = moment.description || moment.reason || ''
        let aiTags: string[] = []

        try {
          const aiResult = await this.generateClipMeta(aiService, aiConfig.model, moment)
          if (aiResult.title) aiTitle = aiResult.title
          if (aiResult.description) aiDescription = aiResult.description
          if (aiResult.tags) aiTags = aiResult.tags
        } catch (err) {
          logger.warn(`AI 标题生成失败: ${clipName}`, err)
        }

        // 4. 保存切片记录
        const clip = videoClipDao.insertClip({
          recordingFileId,
          historyId: historyId || null,
          startMs,
          endMs: startMs + durationMs,
          durationMs,
          videoPath: clipVideoPath,
          coverPath,
          heatScore: moment.heatScore || 0,
          highlightType: moment.type || null,
          aiTitle,
          aiDescription,
          aiTags: JSON.stringify(aiTags),
          status: 'generated',
        })

        clips.push(clip)
      } catch (err) {
        logger.error(`切片生成失败: ${clipName}`, err)
      }
    }

    logger.info(`切片生成完成: ${clips.length}/${moments.length}`)
    return { success: true, clips }
  }

  async batchGenerate(input: BatchClipInput): Promise<ClipGenerateResult> {
    const moments = await this.detectHighlights(input.historyId, input.recordingFileId)
    if (moments.length === 0) {
      return { success: false, error: '未检测到高光时刻' }
    }
    return this.generateClip({
      recordingFileId: input.recordingFileId,
      historyId: input.historyId,
      highlightMoments: moments,
      aiConfig: input.aiConfig,
    })
  }

  async regenerateTitle(clipId: string, aiConfig: ClipGenerateInput['aiConfig']): Promise<{ success: boolean; title?: string; description?: string; tags?: string[]; error?: string }> {
    const clip = videoClipDao.getClipById(clipId)
    if (!clip) return { success: false, error: '切片不存在' }

    const aiService = AIChatService.createService(aiConfig.apiKey, aiConfig.provider, aiConfig.customBaseURL)
    const moment = {
      type: clip.highlightType,
      title: clip.aiTitle || '',
      description: clip.aiDescription || '',
      metrics: [],
    }

    try {
      const aiResult = await this.generateClipMeta(aiService, aiConfig.model, moment)
      videoClipDao.updateClip(clipId, {
        aiTitle: aiResult.title,
        aiDescription: aiResult.description,
        aiTags: JSON.stringify(aiResult.tags),
      })
      return { success: true, ...aiResult }
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err)
      return { success: false, error: msg }
    }
  }

  private async detectHighlights(historyId?: string, recordingFileId?: string): Promise<any[]> {
    if (!historyId) return []

    const history = monitorHistoryDao.getHistoryById(historyId)
    if (!history) return []

    // 从历史记录中获取快照数据
    const snapshots: any[] = []
    const orders: any[] = history.tradeStats?.orders || []

    if (snapshots.length === 0 && orders.length === 0) {
      return []
    }

    const highlights = findHighlights(snapshots, orders, {
      recordingStartTime: history.startTime,
    })

    return highlights
  }

  private async generateClipMeta(
    aiService: AIChatService,
    model: string,
    moment: any,
  ): Promise<{ title: string; description: string; tags: string[] }> {
    const prompt = `你是一个短视频爆款标题专家。根据以下高光时刻信息，生成一个吸引眼球的短视频标题、简介和标签。

高光类型：${moment.type || '未知'}
原始描述：${moment.description || moment.reason || moment.title || ''}
${moment.metrics && moment.metrics.length > 0 ? `数据指标：${moment.metrics.map((m: any) => `${m.label}: ${m.value}`).join(', ')}` : ''}

要求：
1. 标题：10字以内，吸引眼球，带悬念或反差
2. 简介：50字以内，突出亮点
3. 标签：3-5个热门标签

请用JSON格式输出（不要markdown代码块），所有内容用中文：
{"title":"标题","description":"简介","tags":["标签1","标签2","标签3"]}`

    const raw = await aiService.chat([{ role: 'user', content: prompt }], model)
    const cleaned = raw.replace(/```json\n?/g, '').replace(/```\n?/g, '').trim()
    const parsed = JSON.parse(cleaned)

    return {
      title: parsed.title || '高光片段',
      description: parsed.description || '',
      tags: Array.isArray(parsed.tags) ? parsed.tags : [],
    }
  }
}

export const clipService = new ClipService()
