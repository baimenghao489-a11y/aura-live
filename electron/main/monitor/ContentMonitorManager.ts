import { createLogger } from '#/logger'
import { ContentMonitor, type ContentItem, type ContentMonitorConfig } from './ContentMonitor'
import * as contentMonitorDao from '#/database/dao/contentMonitorDao'
import { buildNotifyPayload, notifyAll } from '#/notifier/NotifierManager'
import { downloadDouyinVideo } from './DouyinContentFetcher'
import { VideoAnalysisService } from '#/services/VideoAnalysisService'
import { videoTaskDao, liveReviewDao } from '#/database'
import { decrypt } from '#/utils'
import * as aiProviderConfigDao from '#/database/dao/aiProviderConfigDao'

const logger = createLogger('ContentMonitorManager')

type FetchContentFn = (authorId: string, authorName: string) => Promise<ContentItem[]>

type MonitorEntry = {
  monitor: ContentMonitor
  timer: ReturnType<typeof setInterval> | null
  target: contentMonitorDao.ContentMonitorTargetData
}

class ContentMonitorManager {
  private monitors: Map<string, MonitorEntry> = new Map()
  private fetchFnMap: Map<string, FetchContentFn> = new Map()
  private initialized = false

  registerPlatform(platform: string, fetchFn: FetchContentFn): void {
    this.fetchFnMap.set(platform, fetchFn)
    logger.info(`内容监测平台已注册: ${platform}`)
  }

  initialize(): void {
    if (this.initialized) return
    this.initialized = true

    const targets = contentMonitorDao.getEnabledTargets()
    for (const target of targets) {
      this.startMonitoring(target)
    }
    logger.info(`内容监测管理器初始化完成，共 ${targets.length} 个监测目标`)
  }

  addTarget(data: {
    platform: string
    authorId: string
    authorName: string
    avatarUrl?: string
    homeUrl?: string
    checkIntervalSeconds?: number
    isNotify?: boolean
    notifyScheduleTime?: string
  }): ReturnType<typeof contentMonitorDao.insertTarget> {
    const target = contentMonitorDao.insertTarget(data)
    if (target.isEnabled) {
      this.startMonitoring(target)
    }
    return target
  }

  removeTarget(id: string): boolean {
    this.stopMonitoring(id)
    return contentMonitorDao.deleteTarget(id)
  }

  updateTarget(id: string, updates: Partial<contentMonitorDao.ContentMonitorTargetData>): boolean {
    const old = contentMonitorDao.getTargetById(id)
    const result = contentMonitorDao.updateTarget(id, updates)
    if (result) {
      const updated = contentMonitorDao.getTargetById(id)
      if (updated) {
        this.stopMonitoring(id)
        if (updated.isEnabled) {
          this.startMonitoring(updated)
        }
      }
    }
    return result
  }

  getAllTargets() {
    return contentMonitorDao.getAllTargets()
  }

  getTargetById(id: string) {
    return contentMonitorDao.getTargetById(id)
  }

  getRecords(targetId: string, limit: number = 50, offset: number = 0) {
    return contentMonitorDao.getRecordsByTarget(targetId, limit, offset)
  }

  getRecordCount(targetId: string) {
    return contentMonitorDao.getRecordCountByTarget(targetId)
  }

  private startMonitoring(target: contentMonitorDao.ContentMonitorTargetData): void {
    if (this.monitors.has(target.id)) return

    const config: ContentMonitorConfig = {
      windowSize: 200,
      onNewContent: (item: ContentItem) => {
        this.onNewContent(target, item)
      },
    }

    const monitor = new ContentMonitor(config)
    const existingIds = contentMonitorDao.getRecordsByTarget(target.id, 200).map(r => r.contentId)
    monitor.initialize(`${target.platform}_${target.authorId}`, existingIds)

    const intervalMs = target.checkIntervalSeconds * 1000
    const timer = setInterval(() => {
      this.checkTarget(target.id)
    }, intervalMs)

    this.monitors.set(target.id, { monitor, timer, target })
    logger.info(`开始监测: ${target.platform}/${target.authorName} (${target.authorId}), 间隔 ${target.checkIntervalSeconds}s`)

    this.checkTarget(target.id)
  }

  private stopMonitoring(id: string): void {
    const entry = this.monitors.get(id)
    if (entry) {
      if (entry.timer) clearInterval(entry.timer)
      entry.monitor.clear()
      this.monitors.delete(id)
      logger.info(`停止监测: ${id}`)
    }
  }

  /** Update check interval on all running content monitors */
  updateAllIntervals(intervalSeconds: number): void {
    for (const [id, entry] of this.monitors) {
      if (entry.timer) {
        clearInterval(entry.timer)
      }
      const intervalMs = intervalSeconds * 1000
      entry.timer = setInterval(() => {
        this.checkTarget(id)
      }, intervalMs)
      entry.target.checkIntervalSeconds = intervalSeconds
      logger.info(`更新内容监测间隔: ${entry.target.authorName}, 新间隔: ${intervalSeconds}s`)
    }
  }

  private async checkTarget(targetId: string): Promise<void> {
    const entry = this.monitors.get(targetId)
    if (!entry) return
    const target = entry.target
    const fetchFn = this.fetchFnMap.get(target.platform)
    if (!fetchFn) return

    try {
      const items = await fetchFn(target.authorId, target.authorName)
      entry.monitor.check(`${target.platform}_${target.authorId}`, items)
      contentMonitorDao.updateTargetLastCheck(target.id)
    } catch (error) {
      logger.error(`内容检测失败: ${target.platform}/${target.authorName}`, error)
    }
  }

  private onNewContent(target: contentMonitorDao.ContentMonitorTargetData, item: ContentItem): void {
    if (contentMonitorDao.recordExists(target.id, item.id)) return

    contentMonitorDao.insertRecord({
      targetId: target.id,
      platform: target.platform,
      authorId: target.authorId,
      authorName: target.authorName,
      contentId: item.id,
      contentType: 'video',
      title: item.title,
      description: item.description,
      contentUrl: item.url,
      picUrl: item.picUrl,
      downloadUrl: item.downloadUrl,
      isDownloaded: false,
      publishedAt: item.timestamp,
    })

    this.notifyNewContent(target, item)
  }

  private pendingNotifications: Array<{ time: string; payload: ReturnType<typeof buildNotifyPayload> }> = []
  private scheduledPushTimer: ReturnType<typeof setInterval> | null = null

  private ensureScheduledPush(): void {
    if (this.scheduledPushTimer) return
    this.scheduledPushTimer = setInterval(() => {
      const now = new Date()
      const currentTime = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`
      const toPush = this.pendingNotifications.filter(n => n.time === currentTime)
      if (toPush.length === 0) return

      this.pendingNotifications = this.pendingNotifications.filter(n => n.time !== currentTime)
      for (const item of toPush) {
        notifyAll(item.payload)
      }
    }, 60000)
  }

  private notifyNewContent(target: contentMonitorDao.ContentMonitorTargetData, item: ContentItem): void {
    if (!target.isNotify) return

    const payload = buildNotifyPayload(
      target.authorName,
      new Date().toLocaleDateString('zh-CN'),
      '',
      target.platform,
      item.title || '新内容',
      '',
      '',
      '',
      '',
      [],
      '',
      'content_monitor',
    )

    if (target.notifyScheduleTime) {
      this.pendingNotifications.push({ time: target.notifyScheduleTime, payload })
      this.ensureScheduledPush()
    } else {
      notifyAll(payload)
    }
  }

  private async scheduleVideoAnalysis(target: contentMonitorDao.ContentMonitorTargetData, item: ContentItem): Promise<void> {
    try {
      logger.info(`开始视频拉片分析: ${target.authorName}/${item.id}`)

      const videoPath = await downloadDouyinVideo(item.id, target.authorName)
      if (!videoPath) {
        logger.warn(`视频下载失败，跳过分析: ${item.id}`)
        return
      }

      const chatConfig = aiProviderConfigDao.getConfigByType('chat')
      if (!chatConfig) {
        logger.warn('未找到 AI 配置，跳过视频分析')
        return
      }

      const apiKey = decrypt(chatConfig.apiKeyEncrypted)

      const task = videoTaskDao.insertTask({
        recordingId: item.id,
        fileId: item.id,
        historyId: null,
        targetId: target.id,
        mode: 'video_full',
        status: 'pending',
      })

      const visionDbConfig = aiProviderConfigDao.getConfigByType('vision')
      const asrDbConfig = aiProviderConfigDao.getConfigByType('asr')

      if (!visionDbConfig?.baseUrl || !visionDbConfig?.model) {
        logger.error(`自动分析跳过 - 未配置视觉分析模型: ${target.authorName}/${item.id}`)
        videoTaskDao.updateTaskStatus(task.id, {
          status: 'failed',
          errorMessage: '请先在 AI 模型管理 - 视觉模型中配置 API Key 和模型',
          completedAt: Date.now(),
        })
        return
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
        logger.debug(`视频分析进度: ${progress.stage} ${progress.progress}% - ${progress.message}`)
      })

      const result = await analysisService.analyzeVideo(task.id, videoPath, '', target.id)
      if (!result.success) {
        logger.error(`视频拉片分析失败: ${target.authorName}/${item.id}`, result.error)
        videoTaskDao.updateTaskStatus(task.id, {
          status: 'failed',
          errorMessage: result.error || '分析失败',
          completedAt: Date.now(),
        })
      } else {
        logger.info(`视频拉片分析完成: ${item.id}`)

        const updatedTask = videoTaskDao.getTaskById(task.id)
        const reviewId = updatedTask?.reviewId
        let analysisSummary = ''
        if (reviewId) {
          const review = liveReviewDao.getReviewById(reviewId)
          if (review) {
            analysisSummary = review.overview || review.summaryJson.slice(0, 500)
          }
        }

        notifyAll(buildNotifyPayload(
          target.authorName,
          new Date().toLocaleDateString('zh-CN'),
          '',
          target.platform,
          `📝 ${item.title || '新视频'}\n\n${analysisSummary}`,
          '',
          '',
          '',
          '',
          [],
          '',
          'content_monitor',
        ))
      }
    } catch (error) {
      logger.error(`视频拉片分析失败: ${target.authorName}/${item.id}`, error)
    }
  }

  shutdown(): void {
    for (const [id] of this.monitors) {
      this.stopMonitoring(id)
    }
    this.initialized = false
    logger.info('内容监测管理器已关闭')
  }
}

export const contentMonitorManager = new ContentMonitorManager()

export { ContentMonitorManager as ContentMonitorManagerClass }
