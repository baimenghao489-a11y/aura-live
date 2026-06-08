import fs from 'node:fs/promises'
import path from 'node:path'
import { app } from 'electron'
import { providers as defaultProviders } from 'shared/providers'
import { emitter } from '#/event/eventBus'
import { createLogger } from '#/logger'

/**
 * GitHub 仓库信息，用于构建各 CDN 源 URL。
 * 修改这里可切换数据源仓库。
 */
const REPO_INFO = {
  owner: 'qiutongxue',
  name: 'oba-live-tool',
  branch: 'main',
  file: 'providers.json',
}

/** 多 CDN 源，按优先级依次尝试 */
const PROVIDER_URLS = [
  // 1. jsDelivr CDN
  `https://cdn.jsdelivr.net/gh/${REPO_INFO.owner}/${REPO_INFO.name}@${REPO_INFO.branch}/${REPO_INFO.file}`,
  // 2. 极简CDN (ghproxy 镜像)
  `https://gh-proxy.com/raw.githubusercontent.com/${REPO_INFO.owner}/${REPO_INFO.name}/${REPO_INFO.branch}/${REPO_INFO.file}`,
  // 3. GitHub raw — 兜底
  `https://raw.githubusercontent.com/${REPO_INFO.owner}/${REPO_INFO.name}/${REPO_INFO.branch}/${REPO_INFO.file}`,
]

/** 本地可编辑的 providers 文件（用户可在设置页面修改） */
const PROVIDERS_LOCAL_FILE = 'providers.local.json'

/** 旧版缓存文件名，用于迁移 */
const PROVIDERS_LEGACY_CACHE_FILE = 'providers.cache.json'

export class ProviderService {
  private logger = createLogger('ProviderService')
  private localFilePath: string
  private _providers: Record<string, ProviderInfo> = JSON.parse(JSON.stringify(defaultProviders))

  constructor() {
    this.localFilePath = path.join(app.getPath('userData'), PROVIDERS_LOCAL_FILE)
  }

  get providers(): Record<string, ProviderInfo> {
    return this._providers
  }

  async initialize(): Promise<void> {
    // 1. 尝试从本地文件加载
    const loaded = await this.tryLoadLocal()
    if (loaded) return

    // 2. 没有本地文件，尝试从旧缓存迁移
    const migrated = await this.tryMigrateLegacyCache()
    if (migrated) return

    // 3. 首次运行：从 CDN 下载并保存到本地
    this.logger.info('首次运行，正在从 CDN 下载 providers...')
    await this.fetchRemoteAndSave()
  }

  /** 从本地 providers.local.json 加载，返回是否成功 */
  private async tryLoadLocal(): Promise<boolean> {
    try {
      const data = await fs.readFile(this.localFilePath, 'utf-8')
      const parsed = JSON.parse(data)
      this._providers = { ...JSON.parse(JSON.stringify(defaultProviders)), ...parsed }
      this.logger.debug('已从本地文件加载 providers')
      return true
    } catch {
      return false
    }
  }

  /** 从旧版 providers.cache.json 迁移到新版文件 */
  private async tryMigrateLegacyCache(): Promise<boolean> {
    try {
      const cachePath = path.join(app.getPath('userData'), PROVIDERS_LEGACY_CACHE_FILE)
      const data = await fs.readFile(cachePath, 'utf-8')
      const parsed = JSON.parse(data)
      this._providers = { ...JSON.parse(JSON.stringify(defaultProviders)), ...parsed }
      // 写入新版文件
      await fs.writeFile(this.localFilePath, JSON.stringify(this._providers, null, 2), 'utf-8')
      // 删除旧缓存
      await fs.unlink(cachePath).catch(() => {})
      this.logger.success('已从旧缓存迁移 providers 到本地文件')
      return true
    } catch {
      return false
    }
  }

  /** 获取 providers 文件的原始 JSON 字符串 */
  async getContent(): Promise<string> {
    try {
      return await fs.readFile(this.localFilePath, 'utf-8')
    } catch {
      // 文件不存在时，返回当前内存数据的 JSON
      return JSON.stringify(this._providers, null, 2)
    }
  }

  /** 保存 providers 到本地文件并更新内存 */
  async saveContent(jsonString: string): Promise<void> {
    const parsed = JSON.parse(jsonString) // 先验证 JSON 合法性
    await fs.writeFile(this.localFilePath, jsonString, 'utf-8')
    this._providers = { ...JSON.parse(JSON.stringify(defaultProviders)), ...parsed }
    emitter.emit('providers-updated', this._providers)
    this.logger.success('已保存本地 providers 文件')
  }

  /** 从 CDN 拉取数据并保存到本地文件 */
  private async fetchRemoteAndSave(): Promise<void> {
    const errors: Array<{ url: string; error: unknown }> = []

    for (const url of PROVIDER_URLS) {
      try {
        const response = await fetch(url, { signal: AbortSignal.timeout(10_000) })
        if (!response.ok) {
          throw new Error(`HTTP ${response.status} ${response.statusText}`)
        }
        const data: Record<string, ProviderInfo> = await response.json()
        this._providers = { ...JSON.parse(JSON.stringify(defaultProviders)), ...data }
        const content = JSON.stringify(this._providers, null, 2)
        await fs.writeFile(this.localFilePath, content, 'utf-8')
        emitter.emit('providers-updated', this._providers)
        this.logger.success(`已从 CDN 更新 providers: ${url}`)
        return
      } catch (error) {
        errors.push({ url, error })
        this.logger.warn(`CDN 源获取失败: ${url}`, error)
      }
    }

    // 所有 CDN 都失败时，fallback 到内置默认配置
    this.logger.error(
      `所有 CDN 源均获取失败 (${errors.length}/${PROVIDER_URLS.length})，将使用内置默认配置`,
    )
    this._providers = { ...JSON.parse(JSON.stringify(defaultProviders)) }
    // 将内置配置写入本地文件，后续用户可编辑
    await fs.writeFile(this.localFilePath, JSON.stringify(this._providers, null, 2), 'utf-8')
  }

  /** 手动从 CDN 拉取最新数据并更新本地文件 */
  async refreshFromCDN(): Promise<void> {
    await this.fetchRemoteAndSave()
  }
}

export const providerService = new ProviderService()
