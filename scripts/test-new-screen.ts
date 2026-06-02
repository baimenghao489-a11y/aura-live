import { chromium } from 'playwright'

const CDP_ENDPOINT = 'http://127.0.0.1:9222'

const NEW_SCREEN_URL =
  'https://compass.jinritemai.com/screen/live/shop?live_room_id=7646640132740664110&live_app_id=2079&source=compass-live-overview'

async function sleep(ms: number) {
  return new Promise(resolve => setTimeout(resolve, ms))
}

async function main() {
  console.log('='.repeat(60))
  console.log('  新版罗盘大屏 API 路径探测 v2')
  console.log('='.repeat(60))
  console.log()

  // 1. 获取登录态
  console.log('[1] 获取登录态...')
  let browser
  try {
    browser = await chromium.connectOverCDP(CDP_ENDPOINT)
  } catch (err) {
    console.error('❌ 连接失败')
    process.exit(1)
  }

  const electronPage = browser.contexts()[0]?.pages()[0]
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
  await browser.close()
  console.log('  ✅ 已获取登录态')

  // 2. 启动浏览器
  console.log('\n[2] 启动浏览器，请在弹出的窗口中操作...')
  const testBrowser = await chromium.launch({ headless: false })
  const context = await testBrowser.newContext({
    storageState: JSON.parse(targetStorageState!),
    viewport: { width: 1400, height: 900 },
  })
  const page = await context.newPage()

  // 3. 直接打开新版大屏
  console.log(`\n[3] 访问新版大屏...`)
  console.log(`  ${NEW_SCREEN_URL}`)
  await page.goto(NEW_SCREEN_URL, { waitUntil: 'domcontentloaded', timeout: 30000 })
  await sleep(5000)

  // 4. 检查状态
  let screenCheck = await page.evaluate(() => ({
    url: window.location.href,
    title: document.title,
    bodyPre: document.body?.innerText?.substring(0, 500) || '',
  }))
  console.log(`\n  标题: ${screenCheck.title}`)
  console.log(`  URL: ${screenCheck.url}`)
  console.log(`  内容:\n${screenCheck.bodyPre}`)

  const needLogin = screenCheck.bodyPre.includes('已过期') || screenCheck.bodyPre.includes('重新登录')
  if (needLogin) {
    console.log('\n  ⚠️  登录态已过期，请在浏览器窗口中:')
    console.log('  1. 点击「重新登录」按钮')
    console.log('  2. 扫码登录')
    console.log('  3. 脚本会自动检测登录状态')
    console.log('  (最长等待 180 秒)...')
    // 等待页面跳转 - 登录后页面会刷新
    await page.waitForURL(url => !url.includes('login') && url.includes('screen/live'), { timeout: 180000 }).catch(() => {})
    await sleep(5000)
  }

  // 再次检查
  screenCheck = await page.evaluate(() => ({
    url: window.location.href,
    title: document.title,
    bodyPre: document.body?.innerText?.substring(0, 500) || '',
  }))
  console.log(`\n  登录后标题: ${screenCheck.title}`)
  console.log(`  登录后 URL: ${screenCheck.url}`)

  if (screenCheck.bodyPre.includes('不支持') || screenCheck.bodyPre.includes('身份不符')) {
    console.log('\n  ❌ 账号权限问题 - 请确认是否有大屏访问权限')
    await testBrowser.close()
    process.exit(1)
  }

  // 5. 收集所有 API 请求
  console.log('\n' + '='.repeat(60))
  console.log('[4] 开始捕获所有罗盘 API (持续 60 秒)...')
  console.log('='.repeat(60))

  const apiHits: Record<string, { count: number; sampleUrl: string }> = {}
  const dataApis: any[] = []

  page.on('response', async (response) => {
    const url = response.url()
    if (!url.includes('compass.jinritemai.com') || url.includes('favicon') || url.includes('.js') || url.includes('.css')) return

    const path = url.replace(/\?.*$/, '').replace(/.*compass\.jinritemai\.com/, '')

    if (!apiHits[path]) apiHits[path] = { count: 0, sampleUrl: url }
    apiHits[path].count++

    // 只捕获可能包含经营数据的 API
    if (path.includes('live_screen') || path.includes('live_order') || path.includes('realtime') || path.includes('live_overview') || path.includes('live_base') || path.includes('room_detail')) {
      try {
        const json = await response.json()
        dataApis.push({ path, data: json })
        console.log(`\n  📡 [${path}]`)
        console.log(`     ${JSON.stringify(json).substring(0, 400)}`)
      } catch {}
    }
  })

  // 每 15 秒报一次进度
  for (let i = 0; i < 4; i++) {
    await sleep(15000)
    console.log(`\n  ⏱ [${(i + 1) * 15}s] 已捕获 ${Object.keys(apiHits).length} 个 API 路径`)
  }

  // 6. 输出完整的 API 列表（按路径分组）
  console.log('\n\n' + '='.repeat(60))
  console.log('  📋 完整 API 路径清单')
  console.log('='.repeat(60))

  const sortedPaths = Object.entries(apiHits).sort((a, b) => a[0].localeCompare(b[0]))
  for (const [path, info] of sortedPaths) {
    console.log(`  ${path} (${info.count}次)`)
  }

  console.log('\n' + '='.repeat(60))
  console.log('  📋 经营数据 API 详细响应')
  console.log('='.repeat(60))

  if (dataApis.length === 0) {
    console.log('  (未捕获到经营数据类 API)')
  } else {
    for (const item of dataApis) {
      console.log(`\n  📡 ${item.path}`)
      console.log(`  ${JSON.stringify(item.data).substring(0, 500)}`)
    }
  }

  // 7. 对比旧 API 路径
  const oldPatterns = ['live_order_stream', 'screen/realtime/overview', 'screen/realtime/traffic']
  console.log('\n' + '-'.repeat(60))
  console.log('  旧版 API 路径匹配检查:')
  for (const pattern of oldPatterns) {
    const found = Object.keys(apiHits).some(p => p.includes(pattern))
    console.log(`  ${pattern}: ${found ? '✅ 仍在用' : '❌ 未检测到'}`)
  }

  // 检测新的可能 API 路径
  const newPatterns = ['live_screen', 'live_order', 'live_overview', 'room_detail']
  console.log('\n  新版 API 路径匹配检查:')
  for (const pattern of newPatterns) {
    const found = Object.keys(apiHits).some(p => p.includes(pattern))
    console.log(`  *${pattern}*: ${found ? '✅ 检测到' : '❌ 未检测到'}`)
    if (found) {
      for (const path of Object.keys(apiHits).filter(p => p.includes(pattern))) {
        console.log(`     - ${path}`)
      }
    }
  }

  console.log('\n  浏览器将保持打开 30 秒...')
  await sleep(30000)
  await testBrowser.close()
  console.log('\n  测试结束')
}

main().catch(err => {
  console.error('\n❌ 异常:', err)
  process.exit(1)
})
