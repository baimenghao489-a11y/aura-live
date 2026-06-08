import * as fs from 'node:fs'
import * as path from 'node:path'
import { createLogger } from '#/logger'

const logger = createLogger('DouyinCookieManager')

let _defaultFilePath = ''

export function setCookieDefaultPath(userDataPath: string): void {
  _defaultFilePath = path.join(userDataPath, 'douyin-cookie.json')
}

interface CookieData {
  cookie: string
  updatedAt: number
}

export class DouyinCookieManager {
  private cookie: string = ''
  private updatedAt: number | null = null
  private _filePath: string = ''

  constructor() {
    // lazy init — filePath may be set later via init()
  }

  /**
   * 初始化 Cookie 文件路径。需在 app ready 后调用。
   */
  init(userDataPath: string): void {
    this._filePath = path.join(userDataPath, 'douyin-cookie.json')
    setCookieDefaultPath(userDataPath)
    this.load()
  }

  get filePath(): string {
    return this._filePath || _defaultFilePath || path.join(process.cwd(), 'douyin-cookie.json')
  }

  private load(): void {
    try {
      if (fs.existsSync(this.filePath)) {
        const data: CookieData = JSON.parse(fs.readFileSync(this.filePath, 'utf-8'))
        this.cookie = data.cookie || ''
        this.updatedAt = data.updatedAt || null
        if (this.cookie) {
          logger.info(`加载抖音 Cookie 成功 (${this.cookie.length} 字符)`)
        }
      }
    } catch (err) {
      logger.warn('加载抖音 Cookie 失败', err)
    }
  }

  private save(): void {
    try {
      this.updatedAt = Date.now()
      const data: CookieData = { cookie: this.cookie, updatedAt: this.updatedAt }
      fs.writeFileSync(this.filePath, JSON.stringify(data, null, 2))
    } catch (err) {
      logger.error('保存抖音 Cookie 失败', err)
    }
  }

  getCookie(): string {
    return this.cookie
  }

  setCookie(cookie: string): void {
    // 清理常见的前缀和非法字符
    let cleaned = cookie.trim()
    // 去掉 "Cookie: " 前缀（从 Network 请求头复制时可能带上）
    cleaned = cleaned.replace(/^Cookie:\s*/i, '')
    // 去掉首尾可能的多余引号
    cleaned = cleaned.replace(/^["']|["']$/g, '')
    this.cookie = cleaned
    this.save()
    logger.info(`抖音 Cookie 已更新 (${this.cookie.length} 字符)`)
  }

  hasCookie(): boolean {
    return this.cookie.length > 0
  }

  getCookieHeaders(): Record<string, string> {
    if (!this.cookie) return {}
    return { Cookie: this.cookie }
  }

  getInfo(): { cookie: string; updatedAt: number | null; exists: boolean } {
    return {
      cookie: this.cookie,
      updatedAt: this.updatedAt,
      exists: this.cookie.length > 0,
    }
  }
}

export const douyinCookieManager = new DouyinCookieManager()
