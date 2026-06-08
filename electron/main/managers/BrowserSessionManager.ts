import { app } from 'electron'
import * as fs from 'node:fs'
import * as path from 'node:path'
import type playwright from 'playwright'
import { chromium } from 'playwright-extra'
import stealth from 'puppeteer-extra-plugin-stealth'
import { findChromium } from '#/utils/checkChrome'
import { createLogger } from '#/logger'

const logger = createLogger('BrowserSessionManager')

export interface BrowserSession {
  browser: playwright.Browser
  context: playwright.BrowserContext
  page: playwright.Page
}

export interface BrowserConfig {
  headless?: boolean
  storageState?: string
}

export type StorageState = playwright.BrowserContextOptions['storageState']

chromium.use(stealth())

/**
 * 获取打包内嵌的 Chromium 浏览器路径
 * 开发模式: {项目根}/resources/playwright/chromium/chrome-win/chrome.exe
 * 打包模式: {resourcesPath}/resources/playwright/chromium/chrome-win/chrome.exe
 */
export function getBundledChromiumPath(): string | null {
  const candidates: string[] = []

  if (app.isPackaged) {
    candidates.push(
      path.join(process.resourcesPath, 'resources', 'playwright', 'chromium', 'chrome-win', 'chrome.exe'),
    )
  } else {
    candidates.push(
      path.join(app.getAppPath(), 'resources', 'playwright', 'chromium', 'chrome-win', 'chrome.exe'),
    )
  }

  for (const p of candidates) {
    if (fs.existsSync(p)) {
      logger.info(`发现内嵌 Chromium: ${p}`)
      return p
    }
  }

  return null
}

class BrowserSessionManager {
  private chromePath: string | null = null

  public setChromePath(path: string) {
    this.chromePath = path
  }

  private async resolveChromePath(): Promise<string | null> {
    // 1. 用户手动设置的路径
    if (this.chromePath && fs.existsSync(this.chromePath)) {
      return this.chromePath
    }

    // 2. 自动检测系统已安装的 Chrome/Edge
    try {
      const detectedPath = await findChromium()
      if (detectedPath) {
        this.chromePath = detectedPath
        return detectedPath
      }
    } catch {
      logger.info('未检测到系统 Chrome/Edge，尝试使用内嵌 Chromium')
    }

    // 3. 内嵌 Chromium
    const bundledPath = getBundledChromiumPath()
    if (bundledPath) {
      this.chromePath = bundledPath
      return bundledPath
    }

    return null
  }

  private async createBrowser(headless = true) {
    const chromePath = await this.resolveChromePath()

    if (!chromePath) {
      logger.warn('未找到任何可用的浏览器，尝试使用 Playwright 默认路径')
      return chromium.launch({ headless })
    }

    logger.info(`启动浏览器: ${chromePath}`)
    return chromium.launch({
      headless,
      executablePath: chromePath,
    })
  }

  public async createSession(
    headless = true,
    storageState?: StorageState,
  ): Promise<BrowserSession> {
    const browser = await this.createBrowser(headless)
    const context = await browser.newContext({
      viewport: null, // 显式设置 null，关闭固定视口
      storageState,
    })
    const page = await context.newPage()
    return { browser, context, page }
  }
}

export const browserManager = new BrowserSessionManager()
