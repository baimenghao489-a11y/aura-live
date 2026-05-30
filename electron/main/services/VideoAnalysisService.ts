import * as path from 'node:path'
import * as os from 'node:os'
import * as fs from 'node:fs'
import { createLogger } from '#/logger'
import { monitorHistoryDao, liveReviewDao, videoTaskDao } from '#/database'
import { monitorManager } from '#/monitor/MonitorManager'
import { ReviewGenerator, type ReviewAIConfig } from '#/review/ReviewGenerator'
import { findHighlights } from '#/review/Highlighter'
import { ffmpegService } from './FFmpegService'
import { WhisperService, type WhisperConfig } from './WhisperService'
import { VisionService, type VisionConfig } from './VisionService'
import { keyMomentDetector } from './KeyMomentDetector'
import type { LiveReviewData } from '#/database/dao/liveReviewDao'

const logger = createLogger('VideoAnalysisService')

export interface VideoAnalysisConfig {
  reviewAi: ReviewAIConfig
  whisper: WhisperConfig
  vision: VisionConfig
  tempDir?: string
}

export interface AnalysisProgress {
  taskId: string
  step: 'pending' | 'extracting_audio' | 'transcribing' | 'detecting_moments' | 'extracting_frames' | 'analyzing_frames' | 'generating_review' | 'done' | 'failed'
  progress: number
  message: string
}

export class VideoAnalysisService {
  private config: VideoAnalysisConfig
  private whisperService: WhisperService
  private visionService: VisionService
  private tempDir: string
  private onProgress?: (progress: AnalysisProgress) => void

  constructor(config: VideoAnalysisConfig) {
    this.config = config
    this.whisperService = new WhisperService(config.whisper)
    this.visionService = new VisionService(config.vision)
    this.tempDir = config.tempDir || path.join(os.tmpdir(), 'oba-video-analysis')
    fs.mkdirSync(this.tempDir, { recursive: true })
  }

  setProgressCallback(callback: (progress: AnalysisProgress) => void): void {
    this.onProgress = callback
  }

  private emitProgress(taskId: string, step: AnalysisProgress['step'], progress: number, message: string): void {
    videoTaskDao.updateTaskStatus(taskId, { progress, status: progress >= 100 ? 'done' : 'processing' })
    this.onProgress?.({ taskId, step, progress, message })
  }

  async analyzeVideo(taskId: string, videoPath: string, historyId: string): Promise<{ success: boolean; review?: LiveReviewData; error?: string }> {
    const task = videoTaskDao.getTaskById(taskId)
    if (!task) return { success: false, error: `任务不存在: ${taskId}` }

    videoTaskDao.updateTaskStatus(taskId, { startedAt: Date.now(), status: 'processing' })

    try {
      const history = monitorHistoryDao.getHistoryById(historyId)
      if (!history) return { success: false, error: `直播记录不存在: ${historyId}` }

      this.emitProgress(taskId, 'extracting_audio', 5, '正在提取音频...')
      const audioPath = await ffmpegService.extractAudio(videoPath, this.tempDir)

      this.emitProgress(taskId, 'transcribing', 15, '正在语音转文字...')
      const whisperResult = await this.whisperService.transcribe(audioPath)

      this.emitProgress(taskId, 'detecting_moments', 40, '正在定位关键时段...')
      const snapshots = monitorManager.getSnapshotsForTarget(history.targetId)
      const orders = history.tradeStats?.orders || []
      const keyMoments = keyMomentDetector.detectFromSnapshots(snapshots, orders, history.startTime)

      const highValueSegments = keyMoments.moments.slice(0, 3)

      let visionResults: Awaited<ReturnType<typeof this.visionService.analyzeFrames>> = []
      if (highValueSegments.length > 0) {
        this.emitProgress(taskId, 'extracting_frames', 50, '正在截取关键时间段...')
        const allFrames: { filePath: string; timestampMs: number }[] = []

        for (let i = 0; i < highValueSegments.length; i++) {
          const seg = highValueSegments[i]
          const clipDir = path.join(this.tempDir, `clip_${i}`)
          const clipPath = await ffmpegService.cutClip(videoPath, clipDir, seg.startMs, seg.endMs - seg.startMs, `segment_${i}`)
          const frames = await ffmpegService.extractFrames(clipPath, clipDir, 3000)
          allFrames.push(...frames)
        }

        this.emitProgress(taskId, 'analyzing_frames', 65, '正在分析关键帧画面...')
        visionResults = await this.visionService.analyzeFrames(allFrames)
      }

      this.emitProgress(taskId, 'generating_review', 85, '正在生成复盘报告...')
      const reviewResult = await this.generateCombinedReview(history, whisperResult, visionResults, keyMoments)

      if (reviewResult.review) {
        videoTaskDao.updateTaskStatus(taskId, {
          status: 'done',
          progress: 100,
          reviewId: reviewResult.review.id,
          completedAt: Date.now(),
        })
        this.emitProgress(taskId, 'done', 100, '分析完成')
      }

      return reviewResult
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err)
      logger.error(`视频分析失败: ${msg}`, err)
      videoTaskDao.updateTaskStatus(taskId, { status: 'failed', errorMessage: msg, completedAt: Date.now() })
      this.emitProgress(taskId, 'failed', 0, `分析失败: ${msg}`)
      return { success: false, error: msg }
    }
  }

  private async generateCombinedReview(
    history: MonitorHistoryRecord,
    whisper: { fullText: string; segments: { startMs: number; endMs: number; text: string }[] },
    visionFrames: { timestampMs: number; sceneType: string; description: string; emotion: string; products: string[]; actions: string[] }[],
    keyMoments: Awaited<ReturnType<typeof keyMomentDetector.detectFromSnapshots>>,
  ): Promise<{ success: boolean; review?: LiveReviewData; error?: string }> {
    const durationMin = history.duration ? Math.round(history.duration / 60) : 0

    const fmt = (ms: number) => {
      const s = Math.floor(ms / 1000)
      const m = Math.floor(s / 60)
      const sec = s % 60
      return `${String(m).padStart(2, '0')}:${String(sec).padStart(2, '0')}`
    }

    const promptParts: string[] = []

    promptParts.push(`你是一个专业的抖音直播运营分析师。你需要结合视频画面分析结果、主播话术和成交数据，进行深度复盘。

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
- 未支付订单：${ts.totalOrders - ts.paidOrders}

${ts.productStats && ts.productStats.length > 0 ? `### 商品销售排行
| 商品 | 售价 | 下单 | 付款 | 付款金额 | 付款率 |
|------|------|------|------|---------|-------|
${ts.productStats.sort((a, b) => b.paidAmount - a.paidAmount).slice(0, 5).map(p => `| ${p.productTitle} | ¥${p.price.toFixed(2)} | ${p.quantity} | ${p.paidQuantity} | ¥${p.paidAmount.toFixed(2)} | ${p.quantity > 0 ? ((p.paidQuantity / p.quantity) * 100).toFixed(1) : 0}% |`).join('\n')}` : ''}`)
    }

    if (whisper.segments.length > 0) {
      promptParts.push(`
## 主播完整话术（ASR转写）
时长 ${durationMin} 分钟，共 ${whisper.segments.length} 段话术：
${whisper.segments.map(s => `[${fmt(s.startMs)} - ${fmt(s.endMs)}] ${s.text}`).join('\n')}
`)
    }

    if (visionFrames.length > 0) {
      promptParts.push(`
## 关键帧画面分析
${visionFrames.map(f => `- [${fmt(f.timestampMs)}] 场景: ${f.sceneType} | 情绪: ${f.emotion} | 描述: ${f.description}${f.products.length > 0 ? ` | 商品: ${f.products.join(', ')}` : ''}${f.actions.length > 0 ? ` | 动作: ${f.actions.join(', ')}` : ''}`).join('\n')}
`)
    }

    if (keyMoments.moments.length > 0) {
      promptParts.push(`
## 数据驱动的关键时段
${keyMoments.moments.map(m => `- [${fmt(m.startMs)} - ${fmt(m.endMs)}] 类型: ${m.type} | ${m.reason}`).join('\n')}
`)
    }

    if (history.trafficStats) {
      const ts = history.trafficStats
      promptParts.push(`
## 流量来源
- 总观看：${ts.totalPV}
- 推荐FEED：${ts.feedRatio}%
- 直播广场：${ts.squareRatio}%
- 搜索：${ts.searchRatio}%
- 短视频：${ts.videoRatio}%`)
    }

    if (history.conversionStats) {
      const cs = history.conversionStats
      promptParts.push(`
## 转化数据
- UV价值：${cs.uvValue}
- 客单价：¥${cs.avgOrderPrice.toFixed(2)}
- 订单转化率：${(cs.orderConversionRate * 100).toFixed(2)}%`)
    }

    promptParts.push(`

---
请基于以上所有信息（视频画面、主播话术、成交数据），输出一份深度复盘报告。特别注意分析：

### 一、本场概览
一句话点明本场直播的核心结论。

### 二、话术与画面分析（视频复盘独有的价值）
- **高光话术**：什么话术/动作/展示方式带来了订单增长？
- **流失画面**：什么时段/话术导致观众流失？
- **情绪曲线**：主播情绪状态变化与数据的关系

### 三、商品讲解效果
- 每个商品讲解时段的画面表现和成交效果
- 哪个商品的讲解方式最佳？哪个最差？

### 四、数据亮点与问题
- 流量、转化、商品三个维度的表现

### 五、关键发现
3-5条有数据支撑的发现

### 六、待改进点
按优先级排列

### 七、下场优化建议
具体可执行的话术、排品、节奏建议

### 八、核心指标看板
| 指标 | 数值 | 评级 |
|------|------|------|
| GMV | ¥${history.tradeStats ? history.tradeStats.paidGMV.toFixed(2) : '-'} | - |
| UV价值 | ${history.conversionStats ? history.conversionStats.uvValue : '-'} | - |
| 付款订单 | ${history.tradeStats ? history.tradeStats.paidOrders : '-'} | - |
| 最高在线 | - | - |`)

    const fullPrompt = promptParts.join('\n')

    const { AIChatService } = await import('#/services/AIChatServices')
    const aiService = AIChatService.createService(
      this.config.reviewAi.apiKey,
      this.config.reviewAi.provider,
      this.config.reviewAi.customBaseURL,
    )

    try {
      const rawResponse = await aiService.chat(
        [{ role: 'user', content: fullPrompt }],
        this.config.reviewAi.model,
      )

      const sections = this.extractSections(rawResponse)

      const notesStructured = {
        videoAnalysis: true,
        asr: {
          totalSegments: whisper.segments.length,
          segments: whisper.segments.slice(0, 100).map(s => ({
            start: fmt(s.startMs),
            end: fmt(s.endMs),
            text: s.text.slice(0, 200),
          })),
          fullTextPreview: whisper.fullText.slice(0, 5000),
        },
        vision: {
          totalFrames: visionFrames.length,
          frames: visionFrames.slice(0, 40).map(f => ({
            time: fmt(f.timestampMs),
            sceneType: f.sceneType,
            emotion: f.emotion,
            description: f.description,
            products: f.products,
            actions: f.actions,
          })),
        },
        keyMoments: {
          total: keyMoments.moments.length,
          moments: keyMoments.moments.map(m => ({
            type: m.type,
            start: fmt(m.startMs),
            end: fmt(m.endMs),
            reason: m.reason,
            metrics: m.metrics,
          })),
        },
      }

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
        notes: JSON.stringify(notesStructured),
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

  private extractSections(raw: string) {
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
      highlights: extract('二、话术与画面分析', '三、商品讲解效果'),
      highlightMoments: extract('三、商品讲解效果', '四、数据亮点与问题'),
      improvements: extract('四、数据亮点与问题', '五、关键发现'),
      suggestions: extract('五、关键发现', '六、待改进点'),
      metricsTable: extract('八、核心指标看板', null),
    }
  }
}
