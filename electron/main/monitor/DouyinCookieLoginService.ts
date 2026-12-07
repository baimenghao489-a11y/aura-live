import { createLogger } from '#/logger'
import { douyinCookieManager } from './DouyinCookieManager'

const logger = createLogger('DouyinCookieLogin')

export type CookieLoginStatus =
  | { type: 'checking' }
  | { type: 'success'; cookieLength: number }
  | { type: 'error'; message: string }

type StatusCallback = (status: CookieLoginStatus) => void

export class DouyinCookieLoginService {
  private onStatus: StatusCallback | null = null

  setOnStatus(callback: StatusCallback): void {
    this.onStatus = callback
  }

  private emit(status: CookieLoginStatus): void {
    this.onStatus?.(status)
  }

  async saveCookie(cookie: string): Promise<void> {
    if (!cookie || !cookie.trim()) {
      this.emit({ type: 'error', message: 'Cookie 不能为空' })
      return
    }

    this.emit({ type: 'checking' })

    try {
      const trimmed = cookie.trim()
      douyinCookieManager.setCookie(trimmed)
      logger.info(`Cookie 已保存 (${trimmed.length} 字符)`)
      this.emit({ type: 'success', cookieLength: trimmed.length })
    } catch (err: any) {
      logger.error('保存 Cookie 失败:', err.message)
      this.emit({ type: 'error', message: err.message })
    }
  }

  async clearCookie(): Promise<void> {
    douyinCookieManager.setCookie('')
    logger.info('Cookie 已清除')
  }
}

export const douyinCookieLoginService = new DouyinCookieLoginService()
