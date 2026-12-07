import { chromium } from 'playwright'
import * as readline from 'node:readline'

const CDP_ENDPOINT = 'http://127.0.0.1:9222'

function waitForEnter(message: string): Promise<void> {
  const rl = readline.createInterface({ input: process.stdin, output: process.stdout })
  return new Promise(resolve => {
    rl.question(message, () => {
      rl.close()
      resolve()
    })
  })
}

async function sleep(ms: number) {
  return new Promise(resolve => setTimeout(resolve, ms))
}

async function main() {
  console.log('='.repeat(60))
  console.log('  罗盘直播数据页面 URL 探测工具')
  console.log('='.repeat(60))
  console.log()
  console.log('目的: 找到正确的直播实时数据页面 URL')
  console.log()

  // 1. 从 Electron 获取登录态
  console.log('[1] 从 Electron 提取登录态...')
  let browser
  try {
    browser = await chromium.connectOverCDP(CDP_ENDPOINT)
  } catch (err) {
    console.error('❌ 连接失败，请确保 OBA 直播工具正在运行')
    process.exit(1)
  }

  const electronPage = browser.contexts()[0]?.pages()[0]
  if (!electronPage) {
    console.error('❌ 无法获取 Electron 页面')
    process.exit(1)
  }

  let storageStateStr = ''
  try {
    storageStateStr = await electronPage.evaluate(() => localStorage.getItem('chrome-config') || '')
  } catch {}

  if (!storageStateStr) {
    console.error('❌ 未找到 chrome-config')
    await browser.close()
    process.exit(1)
  }

  const parsedConfig = JSON.parse(storageStateStr)
  const state = parsedConfig.state || parsedConfig
  const contexts = state.contexts || {}
  let targetStorageState: string | null = null
  for (const ctx of Object.values(contexts) as any[]) {
    if (ctx.storageState && ctx.storageState.length > 100) {
      targetStorageState = ctx.storageState
      break
    }
  }

  if (!targetStorageState) {
    console.error('❌ 未找到有效的登录态')
    await browser.close()
    process.exit(1)
  }

  await browser.close()
  console.log('  ✅ 已获取登录态')

  // 2. 启动浏览器
  console.log('\n[2] 启动浏览器...')
  const testBrowser = await chromium.launch({ headless: false })
  const context = await testBrowser.newContext({
    storageState: JSON.parse(targetStorageState),
    viewport: { width: 1400, height: 900 },
  })
  const page = await context.newPage()

  // 3. 记录所有 compass API 请求
  const apiUrls = new Set<string>()
  page.on('response', async (response) => {
    const url = response.url()
    if (url.includes('compass.jinritemai.com') && !url.includes('favicon') && !url.includes('.js') && !url.includes('.css')) {
      const path = url.replace(/\?.*$/, '').replace(/.*compass\.jinritemai\.com/, '')
      if (!apiUrls.has(path)) {
        apiUrls.add(path)
        console.log(`  📡 [API] ${path}`)
      }
    }
  })

  // 4. 打开罗盘页面
  console.log('\n[3] 打开罗盘页面...')
  await page.goto('https://compass.jinritemai.com/shop', {
    waitUntil: 'domcontentloaded',
    timeout: 30000,
  })
  await sleep(5000)

  const loginCheck = await page.evaluate(() => {
    const userNameEl = document.querySelector('div[class^="userName"]')
    return {
      loggedIn: !!userNameEl,
      userName: userNameEl?.textContent?.trim() || '',
      url: window.location.href,
    }
  })

  console.log(`  登录状态: ${loginCheck.loggedIn ? '✅' : '❌'} ${loginCheck.userName}`)
  console.log(`  当前 URL: ${loginCheck.url}`)

  if (!loginCheck.loggedIn) {
    console.log('\n⚠️ 需要手动登录，请在浏览器中完成登录...')
    try {
      await page.waitForSelector('div[class^="userName"]', { timeout: 120000 })
      console.log('  ✅ 登录成功')
    } catch {
      console.error('  ❌ 登录超时')
      await testBrowser.close()
      process.exit(1)
    }
  }

  // 5. 让用户导航到直播数据页面
  console.log('\n' + '='.repeat(60))
  console.log('  👆 请在打开的浏览器中操作:')
  console.log('  1. 点击顶部「直播」下拉菜单')
  console.log('  2. 选择「直播概览及列表」或您常看的直播实时数据页面')
  console.log('  3. 确保页面能显示直播实时数据')
  console.log('  4. 然后回到这里按 Enter 键')
  console.log('='.repeat(60))
  await waitForEnter('\n  按 Enter 继续...')

  // 6. 捕获当前 URL 和页面信息
  const currentState = await page.evaluate(() => ({
    url: window.location.href,
    title: document.title,
  }))
  console.log(`\n  📍 当前页面 URL: ${currentState.url}`)
  console.log(`  📍 页面标题: ${currentState.title}`)

  // 7. 继续监听 30 秒看有哪些 API
  console.log('\n[4] 继续监听 30 秒 API 请求...')
  await sleep(30000)

  // 8. 输出结果
  console.log('\n' + '='.repeat(60))
  console.log('  📋 探测结果')
  console.log('='.repeat(60))
  console.log(`\n  📍 直播数据页面 URL:`)
  console.log(`  ${currentState.url}`)
  console.log(`\n  📡 期间检测到的罗盘 API 路径:`)
  const sortedApis = [...apiUrls].sort()
  for (const api of sortedApis) {
    console.log(`  - ${api}`)
  }

  console.log('\n  浏览器将保持打开 30 秒供查看...')
  await sleep(30000)
  await testBrowser.close()
  console.log('\n  测试结束')
}

main().catch(err => {
  console.error('\n❌ 异常:', err)
  process.exit(1)
})
