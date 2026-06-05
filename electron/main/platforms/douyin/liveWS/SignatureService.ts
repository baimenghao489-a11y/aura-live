import crypto from 'node:crypto'
import { createLogger } from '#/logger'
import { chromium } from 'playwright-extra'
import stealth from 'puppeteer-extra-plugin-stealth'
import { findChromium } from '#/utils/checkChrome'
import { getBundledChromiumPath } from '#/managers/BrowserSessionManager'

chromium.use(stealth())

const logger = createLogger('DouyinSignature')

let signaturePage: import('playwright').Page | null = null
let initPromise: Promise<void> | null = null

async function autoInit(): Promise<void> {
  if (signaturePage) return
  if (initPromise) return initPromise

  initPromise = (async () => {
    try {
      let chromePath: string | undefined
      try {
        chromePath = await findChromium()
      } catch {
        logger.info('签名服务: 未检测到系统 Chrome，尝试内嵌 Chromium')
        chromePath = getBundledChromiumPath() || undefined
      }
      logger.debug(`签名服务: 启动浏览器 ${chromePath || '默认路径'}`)
      const browser = await chromium.launch({
        headless: true,
        executablePath: chromePath || undefined,
      })
      const page = await browser.newPage()
      await page.goto('https://live.douyin.com/', {
        waitUntil: 'domcontentloaded',
        timeout: 30000,
      })
      let loaded = false
      for (let i = 0; i < 6; i++) {
        const hasSign = await page.evaluate(() => !!(window as any).byted_acrawler?.frontierSign).catch(() => false)
        if (hasSign) {
          loaded = true
          break
        }
        logger.debug(`签名服务: 等待 byted_acrawler 加载 (${i + 1}/6)...`)
        await new Promise(r => setTimeout(r, 5000))
      }
      if (!loaded) {
        logger.warn('签名服务: byted_acrawler 未加载，尝试重新加载页面')
        await page.goto('https://live.douyin.com/', { waitUntil: 'networkidle', timeout: 30000 })
        for (let i = 0; i < 3; i++) {
          const hasSign = await page.evaluate(() => !!(window as any).byted_acrawler?.frontierSign).catch(() => false)
          if (hasSign) {
            loaded = true
            break
          }
          await new Promise(r => setTimeout(r, 5000))
        }
      }
      if (loaded) {
        signaturePage = page
        logger.success('抖音签名服务初始化完成')
      } else {
        logger.error('签名服务: byted_acrawler 加载失败，无法计算签名')
        await browser.close().catch(() => {})
      }
    } catch (err) {
      logger.error('初始化签名服务失败:', err)
    }
  })()

  return initPromise
}

export async function initSignatureService(browser?: import('playwright').Browser) {
  if (browser) {
    try {
      const page = await browser.newPage()
      await page.goto('https://live.douyin.com/', {
        waitUntil: 'domcontentloaded',
        timeout: 20000,
      })
      let loaded = false
      for (let i = 0; i < 6; i++) {
        const hasSign = await page.evaluate(() => !!(window as any).byted_acrawler?.frontierSign).catch(() => false)
        if (hasSign) { loaded = true; break }
        await new Promise(r => setTimeout(r, 5000))
      }
      if (!loaded) {
        await page.goto('https://live.douyin.com/', { waitUntil: 'networkidle', timeout: 30000 })
        for (let i = 0; i < 3; i++) {
          const hasSign = await page.evaluate(() => !!(window as any).byted_acrawler?.frontierSign).catch(() => false)
          if (hasSign) { loaded = true; break }
          await new Promise(r => setTimeout(r, 5000))
        }
      }
      if (loaded) {
        signaturePage = page
        logger.success('抖音签名服务初始化完成')
      } else {
        logger.error('签名服务: byted_acrawler 加载失败')
        await page.close().catch(() => {})
      }
    } catch (err) {
      logger.error('初始化签名服务失败:', err)
    }
  } else {
    await autoInit()
  }
}

export async function getSignature(roomId: string, uniqueId: string): Promise<string> {
  if (!signaturePage) {
    logger.info('签名服务未就绪，尝试自动初始化...')
    await autoInit()
  }
  if (!signaturePage) {
    logger.warn('签名服务不可用')
    return ''
  }
  try {
    const rawStub = `live_id=1,aid=6383,version_code=180800,webcast_sdk_version=1.0.15,room_id=${roomId},sub_room_id=,sub_channel_id=,did_rule=3,user_unique_id=${uniqueId},device_platform=web,device_type=,ac=,identity=audience`
    const md5Hash = crypto.createHash('md5').update(rawStub).digest('hex')
    logger.debug(`签名MD5: ${md5Hash}`)
    const result = await signaturePage.evaluate((hash) => {
      const res = (window as any).byted_acrawler?.frontierSign({ 'X-MS-STUB': hash })
      return res?.['X-Bogus'] || ''
    }, md5Hash)
    if (result) {
      logger.debug(`签名计算成功, length=${result.length}`)
    } else {
      logger.warn('签名计算结果为空')
    }
    return result
  } catch (err) {
    logger.error('计算签名失败:', err)
    return ''
  }
}

export async function closeSignatureService() {
  if (signaturePage) {
    const browser = signaturePage.context().browser()
    await signaturePage.close().catch(() => {})
    if (browser) await browser.close().catch(() => {})
    signaturePage = null
  }
  initPromise = null
}
