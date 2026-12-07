import { createLogger } from '#/logger'

const logger = createLogger('ContentMonitor')

export interface ContentItem {
  id: string
  title?: string
  description?: string
  url?: string
  picUrl?: string
  downloadUrl?: string
  timestamp?: number
  authorName?: string
  authorId?: string
}

export interface ContentMonitorConfig {
  windowSize?: number
  onNewContent: (item: ContentItem) => void
}

export class ContentMonitor {
  private windows: Map<string, Set<string>> = new Map()
  private maxWindowSize: number
  private onNewContent: (item: ContentItem) => void

  constructor(config: ContentMonitorConfig) {
    this.maxWindowSize = config.windowSize ?? 100
    this.onNewContent = config.onNewContent
  }

  initialize(authorKey: string, existingIds: string[]): void {
    const window = new Set<string>(existingIds.slice(-this.maxWindowSize))
    this.windows.set(authorKey, window)
    logger.info(`内容监控初始化: ${authorKey}, 已有 ${window.size} 条内容`)
  }

  check(authorKey: string, items: ContentItem[]): void {
    let window = this.windows.get(authorKey)
    if (!window) {
      window = new Set<string>()
      this.windows.set(authorKey, window)
    }

    for (const item of items) {
      if (!item.id) continue

      if (!window.has(item.id)) {
        window.add(item.id)
        if (window.size > this.maxWindowSize) {
          const firstKey = window.values().next().value
          if (firstKey) window.delete(firstKey)
        }

        if (this.isInitialized(authorKey)) {
          logger.info(`发现新内容: [${authorKey}] ${item.title || item.id}`)
          this.onNewContent(item)
        }
      }
    }

    if (!this.isInitialized(authorKey)) {
      logger.info(`内容监控首次同步完成: ${authorKey}, 已缓存 ${window.size} 条`)
    }
  }

  private isInitialized(authorKey: string): boolean {
    const window = this.windows.get(authorKey)
    return window !== undefined && window.size > 0
  }

  getContentIds(authorKey: string): string[] {
    const window = this.windows.get(authorKey)
    return window ? Array.from(window) : []
  }

  clear(authorKey?: string): void {
    if (authorKey) {
      this.windows.delete(authorKey)
    } else {
      this.windows.clear()
    }
  }
}
