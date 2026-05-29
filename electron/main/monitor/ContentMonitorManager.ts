import { createLogger } from '#/logger'
import { ContentMonitor, type ContentItem, type ContentMonitorConfig } from './ContentMonitor'
import * as contentMonitorDao from '#/database/dao/contentMonitorDao'
import { notifyAll, buildNotifyPayload } from '#/notifier/NotifierManager'

const logger = createLogger('ContentMonitorManager')

type FetchContentFn = (authorId: string, authorName: string) => Promise<ContentItem[]>

class ContentMonitorManager {
  private monitors: Map<string, { monitor: ContentMonitor; timer: ReturnType<typeof setInterval> | null }> = new Map()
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
      this.checkTarget(target)
    }, intervalMs)

    this.monitors.set(target.id, { monitor, timer })
    logger.info(`开始监测: ${target.platform}/${target.authorName} (${target.authorId}), 间隔 ${target.checkIntervalSeconds}s`)

    this.checkTarget(target)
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

  private async checkTarget(target: contentMonitorDao.ContentMonitorTargetData): Promise<void> {
    const fetchFn = this.fetchFnMap.get(target.platform)
    if (!fetchFn) return

    const entry = this.monitors.get(target.id)
    if (!entry) return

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
      contentType: item.title ? 'dynamic' : undefined,
      title: item.title,
      description: item.description,
      contentUrl: item.url,
      picUrl: item.picUrl,
      downloadUrl: item.downloadUrl,
      publishedAt: item.timestamp,
    })

    notifyAll(buildNotifyPayload(
      `${target.authorName} 发布了新内容`,
      new Date().toLocaleDateString('zh-CN'),
      '',
      target.platform,
      item.title || '发布了新动态',
      '',
      '',
      '',
      '',
      [],
      `查看详情: ${item.url || target.homeUrl || ''}`,
    ))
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
