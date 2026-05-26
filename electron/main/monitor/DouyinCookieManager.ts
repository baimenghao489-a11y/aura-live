import * as fs from 'node:fs'
import * as path from 'node:path'
import { createLogger } from '#/logger'

const logger = createLogger('DouyinCookieManager')

const COOKIE_FILE = path.join(process.cwd(), 'douyin-cookie.json')

interface CookieData {
  cookie: string
  updatedAt: number
}

export class DouyinCookieManager {
  private cookie: string = ''
  private readonly filePath: string

  constructor(filePath?: string) {
    this.filePath = filePath || COOKIE_FILE
    this.load()
  }

  private load(): void {
    try {
      if (fs.existsSync(this.filePath)) {
        const data: CookieData = JSON.parse(fs.readFileSync(this.filePath, 'utf-8'))
        this.cookie = data.cookie || ''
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
      const data: CookieData = { cookie: this.cookie, updatedAt: Date.now() }
      fs.writeFileSync(this.filePath, JSON.stringify(data, null, 2))
    } catch (err) {
      logger.error('保存抖音 Cookie 失败', err)
    }
  }

  getCookie(): string {
    return this.cookie
  }

  setCookie(cookie: string): void {
    this.cookie = cookie.trim()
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
}

export const douyinCookieManager = new DouyinCookieManager()
