import { chromium } from 'playwright'
import { chromium as playwrightExtraChromium } from 'playwright-extra'
import stealth from 'puppeteer-extra-plugin-stealth'

const CDP_ENDPOINT = 'http://127.0.0.1:9222'

const DOUYIN_LIVE_CONTROL = 'https://fxg.jinritemai.com/ffa/buyin/dashboard/live/control'

// 所有可能的罗盘大屏 URL
const COMPASS_SCREEN_URLS = [
  // 主播版
  { name: '主播版·商家(anchor/shop)', url: 'https://compass.jinritemai.com/screen/anchor/shop?live_room_id=' },
  { name: '主播版·达人(anchor/talent)', url: 'https://compass.jinritemai.com/screen/anchor/talent?live_room_id=' },
  // 经营版/商家版
  { name: '经营版·商家(business/shop)', url: 'https://compass.jinritemai.com/screen/business/shop?live_room_id=' },
  { name: '经营版·达人(business/talent)', url: 'https://compass.jinritemai.com/screen/business/talent?live_room_id=' },
  // 其他可能的路径
  { name: 'shop直播大屏(shop/screen)', url: 'https://compass.jinritemai.com/shop/screen?live_room_id=' },
  { name: 'talent直播大屏(talent/screen)', url: 'https://compass.jinritemai.com/talent/screen?live_room_id=' },
]

async function sleep(ms: number) {
  return new Promise(resolve => setTimeout(resolve, ms))
}

async function main() {
  console.log('='.repeat(60))
  console.log('  电商罗盘大屏数据采集测试 v5')
  console.log('='.repeat(60))
  console.log()

  // ========== 第一步：从 Electron 获取登录态 ==========
  console.log('[1] 从 Electron 提取已保存的登录态...')
  let browser
  try {
    browser = await chromium.connectOverCDP(CDP_ENDPOINT)
    console.log('  ✅ 连接 Electron CDP 成功')
  } catch (err) {
    console.error('  ❌ 连接失败，请确保 OBA 直播工具正在运行')
    process.exit(1)
  }

  const electronPage = browser.contexts()[0]?.pages()[0]
  if (!electronPage) {
    console.error('  ❌ 无法获取 Electron 页面')
    process.exit(1)
  }

  let storageStateStr = ''
  try {
    storageStateStr = await electronPage.evaluate(() => localStorage.getItem('chrome-config') || '')
  } catch (err) {
    console.error(`  ❌ 读取 localStorage 失败: ${err}`)
  }

  if (!storageStateStr) {
    console.log('  ⚠️  localStorage 中未找到 chrome-config')
    await browser.close()
    process.exit(1)
  }

  const parsedConfig = JSON.parse(storageStateStr)
  const state = parsedConfig.state || parsedConfig
  const contexts = state.contexts || {}
  const accountIds = Object.keys(contexts)
  console.log(`  找到 ${accountIds.length} 个账号的配置`)

  let targetStorageState: string | null = null
  for (const accountId of accountIds) {
    const ctx = contexts[accountId]
    if (ctx.storageState && ctx.storageState.length > 100) {
      console.log(`  ✅ 账号 ${accountId}: 找到已保存的登录态 (${ctx.storageState.length} 字符)`)
      targetStorageState = ctx.storageState
      break
    }
  }

  if (!targetStorageState) {
    console.error('\n  ❌ 未找到有效的登录态')
    await browser.close()
    process.exit(1)
  }

  await browser.close()
  console.log('  ✅ Electron 连接已关闭')

  // ========== 第二步：启动浏览器 ==========
  console.log('\n[2] 使用登录态启动 Playwright 浏览器...')
  playwrightExtraChromium.use(stealth())
  const storageState = JSON.parse(targetStorageState)

  const domains = new Set(storageState.cookies?.map((c: any) => c.domain) || [])
  console.log(`  ✅ 登录态包含 ${storageState.cookies?.length || 0} 个 cookie`)
  console.log(`  ✅ 已包含 compass.jinritemai.com cookie: ${[...domains].some((d: string) => d.includes('compass')) ? '是' : '否'}`)

  const testBrowser = await playwrightExtraChromium.launch({ headless: false })
  const context = await testBrowser.newContext({
    storageState: storageState,
    viewport: { width: 1280, height: 800 },
  })
  const page = await context.newPage()
  console.log('  ✅ 新浏览器已启动 (非无头模式)')
  console.log('  ⚠️  请勿关闭弹出的浏览器窗口')

  // ========== 第三步：获取直播间 ID ==========
  console.log(`\n[3] 访问中控台获取直播间 ID...`)

  let roomId = ''
  page.on('response', async (response) => {
    const url = response.url()
    try {
      if (url.includes('promotions_v2?')) {
        const json = await response.json()
        const rid = json?.data?.room_id
        if (rid) {
          roomId = rid
          console.log(`  🏪 [中控台] 获取到直播间ID: ${rid}`)
        }
      }
    } catch {}
  })

  await page.goto(DOUYIN_LIVE_CONTROL, { waitUntil: 'domcontentloaded', timeout: 30000 })
  await sleep(8000)

  const controlCheck = await page.evaluate(() => ({
    url: window.location.href,
    hasGoodsPanel: !!document.querySelector('[class^="goodsPanel"]'),
  }))
  console.log(`  中控台页面: ${controlCheck.url}`)
  console.log(`  商品面板: ${controlCheck.hasGoodsPanel ? '✅' : '❌'}`)

  if (!roomId) {
    console.log('\n  ⚠️  未获取到直播间ID，尝试直接从罗盘获取...')
    await page.goto('https://compass.jinritemai.com/shop', { waitUntil: 'domcontentloaded', timeout: 30000 })
    await sleep(5000)
    // 再次尝试监听
    await sleep(5000)
  }

  if (!roomId) {
    console.log('\n  ❌ 无法获取直播间ID，请确认直播正在进行中')
    console.log('  浏览器将保持打开 60 秒供检查...')
    await sleep(60000)
    await testBrowser.close()
    process.exit(1)
  }

  console.log(`\n[4] ✅ 直播间ID: ${roomId}`)

  // ========== 第四步：尝试登录罗盘 ==========
  console.log('\n[4.1] 检查 compass 登录状态...')
  await page.goto('https://compass.jinritemai.com/shop', { waitUntil: 'domcontentloaded', timeout: 30000 })
  await sleep(5000)

  let isLoggedIn = await page.evaluate(() => {
    const userNameEl = document.querySelector('div[class^="userName"]')
    return {
      loggedIn: !!userNameEl,
      userName: userNameEl?.textContent?.trim() || '',
      url: window.location.href,
    }
  })
  console.log(`  登录状态: ${isLoggedIn.loggedIn ? '✅' : '❌'} ${isLoggedIn.userName}`)
  console.log(`  当前页面: ${isLoggedIn.url}`)

  if (!isLoggedIn.loggedIn) {
    console.log('\n  ⚠️  检测到登录态已过期！')
    console.log('  ==========================================')
    console.log('  请在弹出的浏览器窗口中:')
    console.log('  1. 点击「重新登录」按钮')
    console.log('  2. 用绑定了抖店的抖音号扫码登录')
    console.log('  3. 登录成功后脚本会自动继续')
    console.log('  ==========================================')
    console.log('  等待登录中...（最长等待 180 秒）')

    try {
      // 等待登录成功
      await page.waitForSelector('div[class^="userName"]', { timeout: 180000 })
      isLoggedIn = await page.evaluate(() => {
        const userNameEl = document.querySelector('div[class^="userName"]')
        return {
          loggedIn: !!userNameEl,
          userName: userNameEl?.textContent?.trim() || '',
          url: window.location.href,
        }
      })
      console.log(`  ✅ 登录成功！账号: ${isLoggedIn.userName}`)
      console.log(`  当前页面: ${isLoggedIn.url}`)
    } catch {
      console.error('  ❌ 等待登录超时')
      await testBrowser.close()
      process.exit(1)
    }
  }

  // ========== 第五步：尝试所有罗盘大屏 URL ==========
  console.log('\n[5] 尝试所有可能的罗盘大屏 URL...')
  let successPage = false
  let successUrlName = ''
  const visitedUrls: string[] = []

  for (const { name, url } of COMPASS_SCREEN_URLS) {
    const screenUrl = url + roomId
    console.log(`\n  ➡️ 尝试: ${name}`)
    console.log(`     ${screenUrl}`)

    try {
      await page.goto(screenUrl, { waitUntil: 'domcontentloaded', timeout: 15000 })
    } catch (err) {
      console.log(`     ⏱ 加载超时，继续...`)
    }
    await sleep(5000)

    const check = await page.evaluate(() => {
      const body = document.body?.innerText || ''
      const url = window.location.href
      return {
        url,
        title: document.title,
        bodyPreview: body.substring(0, 400),
        isScreen: url.includes('screen'),
        hasError: body.includes('不支持') || body.includes('身份不符') || body.includes('已过期') || body.includes('找不到'),
      }
    })

    visitedUrls.push(`${name}: ${check.url}`)
    console.log(`     → URL: ${check.url}`)
    console.log(`     → 标题: ${check.title}`)

    if (!check.hasError && check.isScreen) {
      successPage = true
      successUrlName = name
      console.log(`     ✅ 访问成功！`)
      break
    }

    if (check.hasError) {
      console.log(`     ❌ 错误: ${check.bodyPreview.substring(0, 150)}`)
    }
  }

  if (!successPage) {
    console.log('\n  ❌ 所有 URL 均访问失败')
    console.log('\n  📋 访问记录:')
    for (const v of visitedUrls) {
      console.log(`  - ${v}`)
    }
    console.log('\n  浏览器将保持打开 60 秒供手动检查...')
    await sleep(60000)
    await testBrowser.close()
    process.exit(1)
  }

  console.log(`\n  ✅ 成功进入大屏: ${successUrlName}`)

  // ========== 第六步：监听 API 数据 ==========
  console.log('\n' + '='.repeat(60))
  console.log('[6] 开始监听罗盘大屏 API 数据 (持续 60 秒)...')
  console.log('='.repeat(60))

  const capturedData: Record<string, any[]> = {
    live_order_stream: [],
    'screen/realtime/overview': [],
    'screen/realtime/traffic': [],
  }
  const allApiPaths: string[] = []

  page.on('response', async (response) => {
    const url = response.url()
    try {
      if (url.includes('live_order_stream?')) {
        const json = await response.json()
        capturedData.live_order_stream.push(json)
        const items = json.data || []
        console.log(`\n  📦 [实时订单] 收到数据 (${items.length} 条)`)
        console.log(`     响应: ${JSON.stringify(json).substring(0, 400)}`)
      } else if (url.includes('screen/realtime/overview')) {
        const json = await response.json()
        capturedData['screen/realtime/overview'].push(json)
        const d = json?.data
        if (d && d.uv_value !== undefined) {
          console.log(`\n  📊 [转化数据] UV价值=${d.uv_value} 客单价=${d.avg_order_price} 转化率=${d.order_conversion_rate}`)
        } else {
          console.log(`\n  📊 [转化数据] 响应: ${JSON.stringify(json).substring(0, 250)}`)
        }
      } else if (url.includes('screen/realtime/traffic')) {
        const json = await response.json()
        capturedData['screen/realtime/traffic'].push(json)
        const t = json?.data?.traffic
        if (t) {
          console.log(`\n  🔄 [流量数据] 总PV=${t.pv} 推荐=${t.feed_ratio}% 广场=${t.square_ratio}% 搜索=${t.search_ratio}% 短视频=${t.video_ratio}%`)
        } else {
          console.log(`\n  🔄 [流量数据] 响应: ${JSON.stringify(json).substring(0, 250)}`)
        }
      } else if (url.includes('compass.jinritemai.com/screen/') || url.includes('compass.jinritemai.com/api/')) {
        const path = url.replace(/\?.*$/, '').replace(/.*compass\.jinritemai\.com/, '')
        if (!allApiPaths.includes(path)) {
          allApiPaths.push(path)
          console.log(`\n  📡 [API] ${path}`)
        }
      }
    } catch {}
  })

  page.on('request', (request) => {
    const url = request.url()
    if ((url.includes('compass.jinritemai.com/screen/realtime') || url.includes('live_order_stream')) &&
        !url.includes('favicon')) {
      const path = url.replace(/\?.*$/, '').replace(/.*compass\.jinritemai\.com/, '')
      if (!allApiPaths.includes(path)) {
        allApiPaths.push(path)
        console.log(`\n  📡 [API请求] ${path}`)
      }
    }
  })

  const checkInterval = 10000
  const totalWait = 60000
  let elapsed = 0
  let emptyCount = 0

  while (elapsed < totalWait) {
    await sleep(checkInterval)
    elapsed += checkInterval

    const totalOrders = capturedData.live_order_stream.reduce((sum, r) => sum + (r.data?.length || 0), 0)
    const overviewCount = capturedData['screen/realtime/overview'].length
    const trafficCount = capturedData['screen/realtime/traffic'].length

    console.log(`\n  ⏱ [${elapsed / 1000}s] 订单:${capturedData.live_order_stream.length}次(${totalOrders}条) | 转化:${overviewCount}次 | 流量:${trafficCount}次`)

    if (totalOrders > 0 && overviewCount > 0 && trafficCount > 0) {
      console.log('  ✅ 所有数据均已采集到！')
      break
    }

    if (capturedData.live_order_stream.length === 0 && overviewCount === 0 && trafficCount === 0) {
      emptyCount++
      if (emptyCount >= 3) {
        const status = await page.evaluate(() => ({
          url: window.location.href,
          bodyPreview: document.body?.innerText?.substring(0, 500) || '',
        }))
        console.log(`  📄 页面: ${status.url}`)
        console.log(`  📄 内容:\n${status.bodyPreview}`)
      }
    }
  }

  // ========== 结果汇总 ==========
  console.log('\n\n' + '='.repeat(60))
  console.log('  📋 测试结果汇总')
  console.log(`  使用的URL: ${successUrlName}`)
  console.log('='.repeat(60))

  const totalOrders = capturedData.live_order_stream.reduce((sum, r) => sum + (r.data?.length || 0), 0)
  const overviewCount = capturedData['screen/realtime/overview'].length
  const trafficCount = capturedData['screen/realtime/traffic'].length

  console.log(`\n  检测到的 API 请求:`)
  for (const p of [...new Set(allApiPaths)]) {
    console.log(`  - ${p}`)
  }

  console.log(`\n  1) live_order_stream (实时订单):`)
  console.log(`     API 命中: ${capturedData.live_order_stream.length} 次`)
  console.log(`     累计订单: ${totalOrders} 条`)
  if (capturedData.live_order_stream.length > 0) {
    const last = capturedData.live_order_stream[capturedData.live_order_stream.length - 1]
    console.log(`     msg: ${last?.msg}`)
    if (last?.data?.length > 0) {
      for (const item of last.data.slice(0, 5)) {
        const statusMap: Record<number, string> = { 0: '已下单', 1: '已下单', 3: '已付款' }
        const status = statusMap[item.order_status] || `未知(${item.order_status})`
        console.log(`     → ${item.product_title} | ${item.nick_name} | ¥${item.price} | ${status}`)
      }
    }
  } else {
    console.log('     ❌ 未检测到')
  }

  console.log(`\n  2) screen/realtime/overview (转化价值):`)
  console.log(`     API 命中: ${overviewCount} 次`)
  if (overviewCount > 0) {
    const last = capturedData['screen/realtime/overview'][overviewCount - 1]?.data
    console.log(`     UV价值: ${last?.uv_value}`)
    console.log(`     客单价: ${last?.avg_order_price}`)
    console.log(`     转化率: ${last?.order_conversion_rate}`)
  } else {
    console.log('     ❌ 未检测到')
  }

  console.log(`\n  3) screen/realtime/traffic (流量来源):`)
  console.log(`     API 命中: ${trafficCount} 次`)
  if (trafficCount > 0) {
    const last = capturedData['screen/realtime/traffic'][trafficCount - 1]?.data?.traffic
    console.log(`     总PV: ${last?.pv}`)
    console.log(`     推荐FEED: ${last?.feed_ratio}%`)
    console.log(`     直播广场: ${last?.square_ratio}%`)
    console.log(`     搜索: ${last?.search_ratio}%`)
    console.log(`     短视频: ${last?.video_ratio}%`)
  } else {
    console.log('     ❌ 未检测到')
  }

  console.log('\n' + '-'.repeat(60))
  const hasAnyData = totalOrders > 0 || overviewCount > 0 || trafficCount > 0
  const hasApiTraffic = allApiPaths.length > 0

  if (hasAnyData) {
    console.log('  ✅ 结论: 罗盘大屏 API 通信正常')
    if (totalOrders === 0) {
      console.log('  ⚠️  无订单 — 可能直播暂未有新订单')
    }
  } else if (hasApiTraffic) {
    console.log('  ⚠️ 结论: 有 API 请求但数据为空')
    console.log('  可能: 直播中无新数据推送')
  } else {
    console.log('  ❌ 结论: 页面未发出任何罗盘 API 请求')
  }

  console.log('\n  浏览器将保持打开 30 秒...')
  await sleep(30000)
  await testBrowser.close()
  console.log('  测试结束')
}

main().catch(err => {
  console.error('\n❌ 测试异常:', err)
  process.exit(1)
})
