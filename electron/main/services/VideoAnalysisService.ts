import * as path from 'node:path'
import * as os from 'node:os'
import * as fs from 'node:fs'
import { createLogger } from '#/logger'
import { monitorHistoryDao, liveReviewDao, videoTaskDao } from '#/database'
import { ffmpegService } from './FFmpegService'
import { WhisperService, type WhisperConfig } from './WhisperService'
import { VisionService, type VisionConfig, type FrameAnalysis } from './VisionService'
import type { LiveReviewData } from '#/database/dao/liveReviewDao'

const logger = createLogger('VideoAnalysisService')

export type Stage = 'preparing' | 'extracting' | 'transcribing' | 'analyzing_frames' | 'generating_review' | 'done' | 'failed'

export interface VideoAnalysisConfig {
  reviewAi: ReviewAIConfig
  whisper: WhisperConfig
  vision: VisionConfig
  tempDir?: string
}

export interface AnalysisProgress {
  taskId: string
  stage: Stage
  progress: number
  message: string
  stageProgress?: number
  totalStages?: number
}

export interface TranscriptSegment {
  startMs: number
  endMs: number
  text: string
}

export interface SegmentAnalysis {
  startTime: number
  endTime: number
  frames: FrameAnalysis[]
  transcript: string | null
  aiPrompts?: {
    visual: string
    copywriting: string
    recreation: string
  }
}

export interface ViralAnalysis {
  hookScore: number
  hookAnalysis: string
  pacingAnalysis: string
  emotionalArc: string
  keyViralFactors: string[]
  targetAudience: string
  contentFormula: string
  recreationBlueprint: string
}

export interface FullAnalysisResult {
  segments: SegmentAnalysis[]
  transcript: { segments: TranscriptSegment[]; fullText: string }
  viralAnalysis: ViralAnalysis
  duration: number
}

interface ReviewAIConfig {
  apiKey: string
  provider: string
  model: string
  customBaseURL?: string
}

const STAGE_WEIGHTS: { stage: Stage; weight: number }[] = [
  { stage: 'preparing', weight: 0.05 },
  { stage: 'extracting', weight: 0.10 },
  { stage: 'transcribing', weight: 0.15 },
  { stage: 'analyzing_frames', weight: 0.40 },
  { stage: 'generating_review', weight: 0.25 },
]

function fmt(ms: number): string {
  const s = Math.floor(ms / 1000)
  const m = Math.floor(s / 60)
  const sec = s % 60
  return `${String(m).padStart(2, '0')}:${String(sec).padStart(2, '0')}`
}

export class VideoAnalysisService {
  private config: VideoAnalysisConfig
  private whisperService: WhisperService
  private visionService: VisionService
  private tempDir: string
  private onProgress?: (progress: AnalysisProgress) => void
  private currentTaskId: string | null = null

  constructor(config: VideoAnalysisConfig) {
    this.config = config
    this.whisperService = new WhisperService(config.whisper)
    this.whisperService.setOnProgress((message, progress) => {
      if (this.currentTaskId && progress >= 0) {
        this.emitStageProgress(this.currentTaskId, 'transcribing', progress, message)
      }
    })
    this.visionService = new VisionService(config.vision)
    this.tempDir = config.tempDir || path.join(os.tmpdir(), 'oba-video-analysis')
    fs.mkdirSync(this.tempDir, { recursive: true })
  }

  setProgressCallback(callback: (progress: AnalysisProgress) => void): void {
    this.onProgress = callback
  }

  private emitStageProgress(taskId: string, stage: Stage, stagePercent: number, message: string): void {
    let cumulative = 0
    for (const s of STAGE_WEIGHTS) {
      if (s.stage === stage) break
      cumulative += s.weight
    }
    const globalProgress = Math.min(Math.round((cumulative + stagePercent * 0.01 * STAGE_WEIGHTS.find(s => s.stage === stage)!.weight) * 100), 99)

    videoTaskDao.updateTaskStatus(taskId, { progress: globalProgress, status: 'processing' })
    this.onProgress?.({
      taskId, stage, progress: globalProgress, message,
      stageProgress: Math.round(stagePercent),
      totalStages: STAGE_WEIGHTS.length,
    })
  }

  private emitStageComplete(taskId: string, stage: Stage, message: string): void {
    let cumulative = 0
    for (const s of STAGE_WEIGHTS) {
      cumulative += s.weight
      if (s.stage === stage) break
    }
    const globalProgress = Math.min(Math.round(cumulative * 100), 99)
    videoTaskDao.updateTaskStatus(taskId, { progress: globalProgress, status: 'processing' })
    this.onProgress?.({ taskId, stage, progress: globalProgress, message, stageProgress: 100, totalStages: STAGE_WEIGHTS.length })
  }

  private emitDone(taskId: string, reviewId?: string): void {
    videoTaskDao.updateTaskStatus(taskId, { progress: 100, status: 'done', reviewId: reviewId || null, completedAt: Date.now() })
    this.onProgress?.({ taskId, stage: 'done', progress: 100, message: '分析完成', stageProgress: 100, totalStages: STAGE_WEIGHTS.length })
  }

  private emitFailed(taskId: string, error: string): void {
    videoTaskDao.updateTaskStatus(taskId, { status: 'failed', errorMessage: error, completedAt: Date.now() })
    this.onProgress?.({ taskId, stage: 'failed', progress: 0, message: `分析失败: ${error}`, stageProgress: 0, totalStages: STAGE_WEIGHTS.length })
  }

  private createMinimalHistory(targetId?: string): any {
    return {
      id: `minimal_${Date.now()}`,
      targetId: targetId || '',
      hostName: '内容监测',
      startTime: Date.now(),
      duration: 0,
      tradeStats: null,
      trafficStats: null,
      conversionStats: null,
    }
  }

  async analyzeVideo(taskId: string, videoPath: string, historyId: string, targetId?: string): Promise<{ success: boolean; review?: LiveReviewData; error?: string }> {
    this.currentTaskId = taskId
    const task = videoTaskDao.getTaskById(taskId)
    if (!task) return { success: false, error: `任务不存在: ${taskId}` }

    videoTaskDao.updateTaskStatus(taskId, { startedAt: Date.now(), status: 'processing' })
    this.onProgress?.({ taskId, stage: 'preparing', progress: 0, message: '开始分析...', stageProgress: 0, totalStages: STAGE_WEIGHTS.length })

    try {
      const effectiveTargetId = targetId || task.targetId
      const history = historyId ? monitorHistoryDao.getHistoryById(historyId) : null

      if (!history && !historyId) {
        logger.info('内容监测模式：无直播历史，使用最小上下文进行分析')
      }

      const ctx = history || this.createMinimalHistory(effectiveTargetId || undefined)

      this.emitStageProgress(taskId, 'extracting', 0, '正在提取音频和关键帧...')
      const framesDir = path.join(this.tempDir, `${taskId}_frames`)
      fs.mkdirSync(framesDir, { recursive: true })

      const [audioPath, rawFrames, videoDurationMs] = await Promise.all([
        ffmpegService.extractAudio(videoPath, this.tempDir),
        ffmpegService.extractFrames(videoPath, framesDir, 3000),
        ffmpegService.getDuration(videoPath).catch(() => 0),
      ])

      if (videoDurationMs > 0) {
        ctx.duration = videoDurationMs
      }

      this.emitStageComplete(taskId, 'extracting', `音频提取完成，共 ${rawFrames.length} 个关键帧`)

      this.emitStageProgress(taskId, 'transcribing', 0, '正在语音转文字...')
      const whisperResult = await this.whisperService.transcribe(audioPath)
      this.emitStageComplete(taskId, 'transcribing', `语音识别完成: ${whisperResult.segments.length} 段`)

      const totalFrames = rawFrames.length
      this.emitStageProgress(taskId, 'analyzing_frames', 0, `正在分析画面 (0/${totalFrames})...`)
      const BATCH_SIZE = 3
      const visionResults: FrameAnalysis[] = []

      for (let batchStart = 0; batchStart < totalFrames; batchStart += BATCH_SIZE) {
        const batchEnd = Math.min(batchStart + BATCH_SIZE, totalFrames)
        const batch = rawFrames.slice(batchStart, batchEnd)
        const batchResults = await this.visionService.analyzeFrames(batch)
        visionResults.push(...batchResults)

        const stagePct = Math.round((batchEnd / totalFrames) * 100)
        this.emitStageProgress(taskId, 'analyzing_frames', stagePct, `正在分析画面 (${batchEnd}/${totalFrames})...`)
      }

      this.emitStageComplete(taskId, 'analyzing_frames', `画面分析完成: ${visionResults.length}/${totalFrames} 帧`)

      this.emitStageProgress(taskId, 'generating_review', 0, '正在生成逐段拆解...')
      const segments = this.groupSegments(visionResults, whisperResult.segments, ctx.duration || 0)
      this.emitStageProgress(taskId, 'generating_review', 15, `已生成 ${segments.length} 个片段`)

      const { AIChatService } = await import('#/services/AIChatServices')
      const aiService = AIChatService.createService(
        this.config.reviewAi.apiKey,
        this.config.reviewAi.provider,
        this.config.reviewAi.customBaseURL,
      )

      this.emitStageProgress(taskId, 'generating_review', 25, '正在生成每段创作提示词...')
      for (let i = 0; i < segments.length; i++) {
        const seg = segments[i]
        try {
          const segData = {
            startTime: seg.startTime,
            endTime: seg.endTime,
            frames: seg.frames.map(f => ({
              timestamp: f.timestampMs,
              shotType: f.sceneType,
              composition: f.composition,
              cameraMovement: f.cameraMovement,
              emotion: f.emotion,
              description: f.description,
              actions: f.actions,
            })),
            transcript: seg.transcript || '',
          }
          const prompts = await this.generateSegmentPrompts(aiService, segData)
          seg.aiPrompts = prompts
        } catch (err) {
          logger.warn(`片段 ${i} 提示词生成失败: ${err}`)
        }

        const promptPct = 25 + Math.round(((i + 1) / segments.length) * 30)
        this.emitStageProgress(taskId, 'generating_review', promptPct, `正在生成创作提示词 (${i + 1}/${segments.length})...`)
      }

      this.emitStageProgress(taskId, 'generating_review', 60, '正在分析爆款密码...')
      const viralAnalysis = await this.generateViralAnalysis(aiService, ctx, whisperResult, segments)
      this.emitStageProgress(taskId, 'generating_review', 75, '爆款分析完成')

      this.emitStageProgress(taskId, 'generating_review', 85, historyId ? '正在生成复盘报告...' : '正在生成爆款分析报告...')
      const fullTranscript = whisperResult.segments.map(s => `[${fmt(s.startMs)}-${fmt(s.endMs)}] ${s.text}`).join('\n')
      const segmentsSummary = segments.map(s => {
        const frameDescs = s.frames.map(f => f.description).filter(Boolean).join('; ')
        return `[${fmt(s.startTime)}-${fmt(s.endTime)}] ${frameDescs} | 文案: ${s.transcript || '无'}`
      }).join('\n')

      const reviewResult = await this.generateCombinedReview(aiService, ctx, fullTranscript, segmentsSummary, viralAnalysis, !historyId)
      this.emitStageComplete(taskId, 'generating_review', '复盘报告生成完成')

      const fullResult: FullAnalysisResult = {
        segments,
        transcript: whisperResult,
        viralAnalysis,
        duration: ctx.duration || 0,
      }

      if (reviewResult.success && reviewResult.review) {
        liveReviewDao.updateReview(reviewResult.review.id, { notes: JSON.stringify(fullResult) })
        this.emitDone(taskId, reviewResult.review.id)
      } else {
        this.emitFailed(taskId, reviewResult.error || '生成复盘报告失败')
      }

      return reviewResult
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err)
      logger.error(`视频分析失败: ${msg}`, err)
      this.emitFailed(this.currentTaskId || taskId, msg)
      return { success: false, error: msg }
    }
  }

  /**
   * Analyze a video using an existing transcript (skip download/extract/transcribe steps).
   * Used by the two-step flow: transcribe first, then analyze.
   */
  async analyzeWithExistingTranscript(
    taskId: string,
    videoPath: string,
    transcriptData: { segments: TranscriptSegment[]; fullText: string },
    targetId: string,
    title?: string,
  ): Promise<{ success: boolean; reviewId?: string; error?: string }> {
    this.currentTaskId = taskId
    const task = videoTaskDao.getTaskById(taskId)
    if (!task) return { success: false, error: `任务不存在: ${taskId}` }

    videoTaskDao.updateTaskStatus(taskId, { startedAt: Date.now(), status: 'processing' })
    this.onProgress?.({ taskId, stage: 'preparing', progress: 0, message: '开始分析...', stageProgress: 0, totalStages: STAGE_WEIGHTS.length })

    try {
      const ctx = this.createMinimalHistory(targetId)
      ctx.streamTitle = title || ''

      // Extract frames + get duration in parallel (skip audio extraction)
      this.emitStageProgress(taskId, 'extracting', 0, '正在提取关键帧...')
      const framesDir = path.join(this.tempDir, `${taskId}_frames`)
      fs.mkdirSync(framesDir, { recursive: true })

      const [videoDurationMs, rawFrames] = await Promise.all([
        ffmpegService.getDuration(videoPath).catch(() => 0),
        ffmpegService.extractFrames(videoPath, framesDir, 3000),
      ])

      if (videoDurationMs > 0) ctx.duration = videoDurationMs
      this.emitStageComplete(taskId, 'extracting', `关键帧提取完成: ${rawFrames.length} 帧`)

      // Vision analysis
      const totalFrames = rawFrames.length
      this.emitStageProgress(taskId, 'analyzing_frames', 0, `正在分析画面 (0/${totalFrames})...`)
      const BATCH_SIZE = 3
      const visionResults: FrameAnalysis[] = []

      for (let batchStart = 0; batchStart < totalFrames; batchStart += BATCH_SIZE) {
        const batchEnd = Math.min(batchStart + BATCH_SIZE, totalFrames)
        const batch = rawFrames.slice(batchStart, batchEnd)
        const batchResults = await this.visionService.analyzeFrames(batch)
        visionResults.push(...batchResults)

        const stagePct = Math.round((batchEnd / totalFrames) * 100)
        this.emitStageProgress(taskId, 'analyzing_frames', stagePct, `正在分析画面 (${batchEnd}/${totalFrames})...`)
      }

      this.emitStageComplete(taskId, 'analyzing_frames', `画面分析完成: ${visionResults.length}/${totalFrames} 帧`)

      // Group segments
      this.emitStageProgress(taskId, 'generating_review', 0, '正在生成逐段拆解...')
      const segments = this.groupSegments(visionResults, transcriptData.segments, ctx.duration || 0)
      this.emitStageProgress(taskId, 'generating_review', 15, `已生成 ${segments.length} 个片段`)

      // Generate segment prompts
      const { AIChatService } = await import('#/services/AIChatServices')
      const aiService = AIChatService.createService(
        this.config.reviewAi.apiKey,
        this.config.reviewAi.provider,
        this.config.reviewAi.customBaseURL,
      )

      this.emitStageProgress(taskId, 'generating_review', 25, '正在生成创作提示词...')
      for (let i = 0; i < segments.length; i++) {
        const seg = segments[i]
        try {
          const segData = {
            startTime: seg.startTime,
            endTime: seg.endTime,
            frames: seg.frames.map(f => ({
              timestamp: f.timestampMs,
              shotType: f.sceneType,
              composition: f.composition,
              cameraMovement: f.cameraMovement,
              emotion: f.emotion,
              description: f.description,
              actions: f.actions,
            })),
            transcript: seg.transcript || '',
          }
          const prompts = await this.generateSegmentPrompts(aiService, segData)
          seg.aiPrompts = prompts
        } catch (err) {
          logger.warn(`片段 ${i} 提示词生成失败: ${err}`)
        }
        const promptPct = 25 + Math.round(((i + 1) / segments.length) * 15)
        this.emitStageProgress(taskId, 'generating_review', promptPct, `正在生成创作提示词 (${i + 1}/${segments.length})...`)
      }

      // Generate viral analysis
      this.emitStageProgress(taskId, 'generating_review', 45, '正在分析爆款密码...')
      const viralAnalysis = await this.generateViralAnalysis(aiService, ctx, transcriptData, segments)
      this.emitStageProgress(taskId, 'generating_review', 55, '爆款分析完成')

      // Generate content analysis report
      this.emitStageProgress(taskId, 'generating_review', 65, '正在生成爆款分析报告...')
      const fullTranscript = transcriptData.fullText || transcriptData.segments.map(s => s.text).join(' ')
      const segmentsSummary = segments.map(s => {
        const frameDescs = s.frames.map(f => `[${fmt(s.startTime)}] ${f.description}`).filter(Boolean).join('; ')
        return `[${fmt(s.startTime)}-${fmt(s.endTime)}] ${frameDescs} | 文案: ${s.transcript || '无'}`
      }).join('\n')

      const reviewResult = await this.generateContentAnalysisReport(aiService, ctx, fullTranscript, segmentsSummary, viralAnalysis)
      this.emitStageComplete(taskId, 'generating_review', '分析报告生成完成')

      // Assemble full result
      const fullResult: FullAnalysisResult = {
        segments,
        transcript: transcriptData,
        viralAnalysis,
        duration: ctx.duration || 0,
      }

      // Save to database — update existing review (created during transcribe step) or create new one
      const reviewId = task.recordingId || taskId
      const existingReview = liveReviewDao.getReviewById(reviewId)
      if (existingReview) {
        liveReviewDao.updateReview(reviewId, { notes: JSON.stringify(fullResult) })
        if (reviewResult.success && reviewResult.review) {
          liveReviewDao.updateReview(reviewId, { summaryJson: reviewResult.review.summaryJson })
        }
      } else if (reviewResult.success && reviewResult.review) {
        liveReviewDao.updateReview(reviewResult.review.id, { notes: JSON.stringify(fullResult) })
      }

      videoTaskDao.updateTaskStatus(taskId, {
        status: 'done',
        progress: 100,
        reviewId,
        completedAt: Date.now(),
      })
      this.onProgress?.({ taskId, stage: 'done', progress: 100, message: '分析完成', stageProgress: 100, totalStages: STAGE_WEIGHTS.length })

      logger.info(`内容监测AI分析完成: ${taskId}`)
      return { success: true, reviewId }
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err)
      logger.error(`AI分析失败: ${msg}`, err)
      this.emitFailed(taskId, msg)
      return { success: false, error: msg }
    }
  }

  private groupSegments(
    frames: FrameAnalysis[],
    transcript: TranscriptSegment[],
    duration: number,
  ): SegmentAnalysis[] {
    if (frames.length === 0 && transcript.length === 0) return []

    const segmentDuration = 3000
    const segments: SegmentAnalysis[] = []
    let currentFrames: FrameAnalysis[] = []
    let segmentStart = 0

    for (const frame of frames) {
      if (frame.timestampMs - segmentStart >= segmentDuration && currentFrames.length > 0) {
        const segEnd = frame.timestampMs
        const segTranscript = this.getTranscriptForRange(transcript, segmentStart, segEnd)
        segments.push({
          startTime: segmentStart,
          endTime: segEnd,
          frames: currentFrames,
          transcript: segTranscript,
        })
        currentFrames = []
        segmentStart = segEnd
      }
      currentFrames.push(frame)
    }

    if (currentFrames.length > 0) {
      const segEnd = duration > 0 ? Math.min(duration, currentFrames[currentFrames.length - 1].timestampMs + segmentDuration) : currentFrames[currentFrames.length - 1].timestampMs + segmentDuration
      const segTranscript = this.getTranscriptForRange(transcript, segmentStart, segEnd)
      segments.push({
        startTime: segmentStart,
        endTime: segEnd,
        frames: currentFrames,
        transcript: segTranscript,
      })
    }

    return segments
  }

  private getTranscriptForRange(transcript: TranscriptSegment[], start: number, end: number): string | null {
    const texts: string[] = []
    for (const seg of transcript) {
      if (seg.endMs > start && seg.startMs < end) {
        texts.push(seg.text)
      }
    }
    return texts.length > 0 ? texts.join(' ') : null
  }

  private async generateSegmentPrompts(
    aiService: any,
    segData: { startTime: number; endTime: number; frames: any[]; transcript: string },
  ): Promise<{ visual: string; copywriting: string; recreation: string }> {
    const framesSummary = JSON.stringify(segData.frames.map(f => ({
      time: fmt(f.timestamp),
      shotType: f.shotType,
      composition: f.composition,
      cameraMovement: f.cameraMovement,
      emotion: f.emotion,
      description: f.description,
    })), null, 2)

    const prompt = `你是一位短视频创作导演和文案专家。
根据提供的视频片段分析数据（包含画面分析和对应文案），请生成三种AI提示词：
1. **visual**：用于AI生图/生视频工具复现这个片段的画面风格和内容。描述要具体，包含景别、光线、人物动作、色调。
2. **copywriting**：用于AI写出类似风格和节奏的文案/口播稿。指明风格、句式、字数、情绪。
3. **recreation**：完整的拍摄指导，包括景别、运镜、道具、演员指导、后期处理。

片段时间：${fmt(segData.startTime)} - ${fmt(segData.endTime)}

画面分析：
${framesSummary}

对应口播文案：
${segData.transcript || '无'}

请用JSON格式输出（不要markdown代码块），visual/copywriting/recreation 三个字段的内容**全部用中文回答**：
{"visual":"...","copywriting":"...","recreation":"..."}`

    try {
      const raw = await aiService.chat([{ role: 'user', content: prompt }], this.config.reviewAi.model)
      const cleaned = raw.replace(/```json\n?/g, '').replace(/```\n?/g, '').trim()
      const parsed = JSON.parse(cleaned)
      return {
        visual: parsed.visual || '',
        copywriting: parsed.copywriting || '',
        recreation: parsed.recreation || '',
      }
    } catch {
      return { visual: '', copywriting: '', recreation: '' }
    }
  }

  private async generateViralAnalysis(
    aiService: any,
    history: any,
    whisperResult: { fullText: string; segments: TranscriptSegment[] },
    segments: SegmentAnalysis[],
  ): Promise<ViralAnalysis> {
    const fullTranscript = whisperResult.fullText || whisperResult.segments.map(s => s.text).join(' ')
    const segmentsSummary = segments.map(s => {
      const frameDescs = s.frames.map(f => `[${fmt(s.startTime)}] ${f.description}`).join('\n')
      return `[${fmt(s.startTime)}-${fmt(s.endTime)}]\n${frameDescs}\n文案: ${s.transcript || '无'}`
    }).join('\n\n')

    const durationMin = history.duration ? Math.round(history.duration / 60000) : 0

    const prompt = `你是一位顶级的短视频运营专家和爆款分析师。
请分析以下视频的"爆款密码"——它为什么能火？能让人停留、点赞、转发的核心要素是什么？

视频信息：
- 主播：${history.hostName}
- 时长：${durationMin} 分钟

完整口播文案：
${fullTranscript}

逐秒画面分析摘要：
${segmentsSummary}

请用JSON格式输出：
{
  "hookScore": 8,
  "hookAnalysis": "前3秒钩子分析：具体描述开头如何抓住注意力",
  "pacingAnalysis": "节奏分析：信息密度、画面切换频率",
  "emotionalArc": "情绪曲线：描述从开头到结尾的情绪变化轨迹",
  "keyViralFactors": ["爆点因素1", "爆点因素2"],
  "targetAudience": "目标受众画像",
  "contentFormula": "这条视频的底层内容公式",
  "recreationBlueprint": "如何复刻这类爆款的分步指南：\\n1. ...\\n2. ...\\n3. ..."
}`

    try {
      const raw = await aiService.chat([{ role: 'user', content: prompt }], this.config.reviewAi.model)
      const cleaned = raw.replace(/```json\n?/g, '').replace(/```\n?/g, '').trim()
      const parsed = JSON.parse(cleaned)
      return {
        hookScore: parsed.hookScore || 0,
        hookAnalysis: parsed.hookAnalysis || '',
        pacingAnalysis: parsed.pacingAnalysis || '',
        emotionalArc: parsed.emotionalArc || '',
        keyViralFactors: Array.isArray(parsed.keyViralFactors) ? parsed.keyViralFactors : [],
        targetAudience: parsed.targetAudience || '',
        contentFormula: parsed.contentFormula || '',
        recreationBlueprint: parsed.recreationBlueprint || '',
      }
    } catch {
      return {
        hookScore: 0,
        hookAnalysis: '',
        pacingAnalysis: '',
        emotionalArc: '',
        keyViralFactors: [],
        targetAudience: '',
        contentFormula: '',
        recreationBlueprint: '',
      }
    }
  }

  private async generateCombinedReview(
    aiService: any,
    history: any,
    fullTranscript: string,
    segmentsSummary: string,
    viral: ViralAnalysis,
    isContentAnalysis = false,
  ): Promise<{ success: boolean; review?: LiveReviewData; error?: string }> {
    if (isContentAnalysis) {
      return this.generateContentAnalysisReport(aiService, history, fullTranscript, segmentsSummary, viral)
    }
    return this.generateLiveReviewReport(aiService, history, fullTranscript, segmentsSummary, viral)
  }

  private async generateContentAnalysisReport(
    aiService: any,
    history: any,
    fullTranscript: string,
    segmentsSummary: string,
    viral: ViralAnalysis,
  ): Promise<{ success: boolean; review?: LiveReviewData; error?: string }> {
    const prompt = `你是一位顶级的短视频内容分析师和爆款策划专家。
请根据以下视频的完整分析数据，输出一份**内容爆款分析报告**。报告要专业、有洞察、可落地。

## 视频信息
- 创作者：${history.hostName}
- 视频时长：${history.duration ? Math.round(history.duration / 60000) : '-'} 分钟

## 完整口播文案
${fullTranscript || '（无语音内容）'}

## 逐秒画面分析摘要
${segmentsSummary || '（无画面分析）'}

## 爆款分析数据
- 钩子评分：${viral.hookScore}/10
- 钩子分析：${viral.hookAnalysis}
- 节奏分析：${viral.pacingAnalysis}
- 情绪曲线：${viral.emotionalArc}
- 目标受众：${viral.targetAudience}
- 爆点因素：${viral.keyViralFactors.join(', ')}
- 内容公式：${viral.contentFormula}
- 复刻指南：${viral.recreationBlueprint}

---
请基于以上所有信息，输出一份完整的内容爆款分析报告。格式如下（注意不要有markdown代码块包裹，直接输出内容）：

### 一、爆款指数总评
综合评分和一句话总结。

### 二、前3秒钩子深度拆解
具体分析前3-5秒是如何抓住注意力的，用了什么技巧（悬念/反差/痛点/热点等）。

### 三、内容结构与节奏分析
分析视频的整体结构：开头钩子 → 正文展开 → 结尾引导，以及信息密度的节奏安排。

### 四、画面语言分析
分析景别、运镜、构图、色调、人物表现等视觉元素的使用。

### 五、话术与口播分析
分析文案风格、情感传递、关键话术技巧、互动引导方式。

### 六、情绪曲线
描述观众在观看过程中的情绪变化轨迹：从好奇→兴趣→高潮→行动。

### 七、爆款密码总结
总结核心爆点因素，说明这条视频为什么能火。

### 八、受众画像
分析目标受众特征：年龄、性别、兴趣、痛点、需求。

### 九、复刻指南
给出具体的分步骤复刻建议，包括选题、结构、话术、画面、后期等维度。

### 十、改进建议
指出可以优化的空间，提出具体的改进方向。`

    try {
      const rawResponse = await aiService.chat([{ role: 'user', content: prompt }], this.config.reviewAi.model)

      const reviewData = {
        id: `review_${history.id}_${Date.now()}`,
        historyId: history.id,
        targetId: history.targetId,
        accountId: null,
        summaryJson: rawResponse,
        overview: '',
        highlights: '',
        highlightMoments: '',
        improvements: '',
        suggestions: '',
        metricsTable: '',
        notes: null,
        tags: null,
        notifyChannels: null,
        promptTokens: null,
        completionTokens: null,
        totalTokens: null,
        modelUsed: this.config.reviewAi.model,
      }

      const review = liveReviewDao.insertLiveReview(reviewData)
      return { success: true, review }
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err)
      return { success: false, error: msg }
    }
  }

  private async generateLiveReviewReport(
    aiService: any,
    history: any,
    fullTranscript: string,
    segmentsSummary: string,
    viral: ViralAnalysis,
  ): Promise<{ success: boolean; review?: LiveReviewData; error?: string }> {
    const durationMin = history.duration ? Math.round(history.duration / 60000) : 0

    const promptParts: string[] = []
    promptParts.push(`你是一个专业的直播运营分析师。你需要结合视频画面分析结果、主播话术，进行深度复盘。

## 直播基本信息
- 主播：${history.hostName}
- 开播时间：${new Date(history.startTime).toLocaleString('zh-CN')}
- 直播时长：${durationMin} 分钟
`)

    if (history.tradeStats) {
      const ts = history.tradeStats
      const paidRate = ts.totalOrders > 0 ? ((ts.paidOrders / ts.totalOrders) * 100).toFixed(1) : '0'
      promptParts.push(`
## 交易数据
- 总订单：${ts.totalOrders} | 已付款：${ts.paidOrders}
- 总GMV：¥${ts.totalGMV.toFixed(2)} | 已付款GMV：¥${ts.paidGMV.toFixed(2)}
- 付款率：${paidRate}%
`)

      if (ts.productStats && ts.productStats.length > 0) {
        promptParts.push(`### 商品销售排行
${ts.productStats.sort((a: any, b: any) => b.paidAmount - a.paidAmount).slice(0, 5).map((p: any) => `- ${p.productTitle}: ¥${p.price} (下单${p.quantity}, 付款${p.paidQuantity})`).join('\n')}`)
      }
    }

    promptParts.push(`
## 主播完整话术
${fullTranscript || '（无语音内容）'}

## 逐秒画面分析摘要
${segmentsSummary || '（无画面分析）'}

## 爆款分析
- 钩子评分：${viral.hookScore}/10
- 钩子分析：${viral.hookAnalysis}
- 情绪曲线：${viral.emotionalArc}
- 爆点因素：${viral.keyViralFactors.join(', ')}

---
请基于以上所有信息，输出一份深度复盘报告。特别注意分析：

### 一、本场概览
一句话点明核心结论。

### 二、话术与画面分析
- **高光话术**：什么话术/展示方式最有效？
- **情绪曲线**：主播情绪状态变化
- **钩子分析**：视频前几秒如何抓住注意力？

### 三、爆款密码总结
- 核心爆点因素
- 复刻建议

### 四、数据亮点与问题
- 流量、转化维度的表现

### 五、关键发现

### 六、待改进点

### 七、下场优化建议
具体可执行的话术、节奏、内容建议

### 八、核心指标看板
| 指标 | 数值 | 评级 |
|------|------|------|
| 钩子评分 | ${viral.hookScore}/10 | - |
| 直播时长 | ${durationMin}分钟 | - |
| 总GMV | ¥${history.tradeStats ? history.tradeStats.paidGMV.toFixed(2) : '-'} | - |
| 付款订单 | ${history.tradeStats ? history.tradeStats.paidOrders : '-'} | - |`)

    const fullPrompt = promptParts.join('\n')

    try {
      const rawResponse = await aiService.chat([{ role: 'user', content: fullPrompt }], this.config.reviewAi.model)

      const sections = this.extractLiveReviewSections(rawResponse)

      const reviewData = {
        id: `review_${history.id}_${Date.now()}`,
        historyId: history.id,
        targetId: history.targetId,
        accountId: null,
        summaryJson: rawResponse,
        overview: sections.overview,
        highlights: sections.highlights,
        highlightMoments: sections.highlightMoments,
        improvements: sections.improvements,
        suggestions: sections.suggestions,
        metricsTable: sections.metricsTable,
        notes: null,
        tags: null,
        notifyChannels: null,
        promptTokens: null,
        completionTokens: null,
        totalTokens: null,
        modelUsed: this.config.reviewAi.model,
      }

      const review = liveReviewDao.insertLiveReview(reviewData)
      return { success: true, review }
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err)
      return { success: false, error: msg }
    }
  }

  private extractLiveReviewSections(raw: string) {
    const extract = (start: string, end: string | null): string => {
      const si = raw.indexOf(start)
      if (si === -1) return raw.slice(0, 200)
      const from = si + start.length
      if (!end) return raw.slice(from).trim()
      const ei = raw.indexOf(end, from)
      return ei === -1 ? raw.slice(from).trim() : raw.slice(from, ei).trim()
    }

    return {
      overview: extract('一、本场概览', '二、话术与画面分析'),
      highlights: extract('二、话术与画面分析', '三、爆款密码总结'),
      highlightMoments: extract('三、爆款密码总结', '四、数据亮点与问题'),
      improvements: extract('四、数据亮点与问题', '五、关键发现'),
      suggestions: extract('五、关键发现', '六、待改进点'),
      metricsTable: extract('八、核心指标看板', null),
    }
  }
}
