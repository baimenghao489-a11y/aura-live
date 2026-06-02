import { chromium } from 'playwright'
import { Browser, Page } from 'playwright'

const CDP_ENDPOINT = 'http://127.0.0.1:9222'

async function sleep(ms: number) {
  return new Promise(resolve => setTimeout(resolve, ms))
}

async function main() {
  console.log('='.repeat(60))
  console.log('  通过 CDP 枚举所有 Target')
  console.log('='.repeat(60))
  console.log()

  // 使用 CDP 直接连接
  const browser = await chromium.connectOverCDP(CDP_ENDPOINT)
  console.log('  ✅ 已连接\n')

  // 枚举所有上下文和页面
  console.log('[1] 所有 BrowserContext:')
  for (let ci = 0; ci < browser.contexts().length; ci++) {
    const ctx = browser.contexts()[ci]
    console.log(`  Context[${ci}]:`)
    for (let pi = 0; pi < ctx.pages().length; pi++) {
      const page = ctx.pages()[pi]
      let url = '', title = ''
      try { url = page.url() } catch (e: any) { url = `ERROR: ${e.message}` }
      try { title = await page.title() } catch (e: any) { title = `ERROR: ${e.message}` }
      console.log(`    Page[${pi}]: ${title}`)
      console.log(`      url: ${url}`)
    }
  }

  // 尝试通过 CDPSession 直接连接查看所有 targets
  console.log('\n[2] 尝试 CDP 直接获取所有 target...')
  try {
    const cdpSession = await (browser as any).contexts()[0]?.pages()[0]?.context()?.cdpSession
    if (cdpSession) {
      const targets = await cdpSession.send('Target.getTargets')
      console.log(`  共 ${targets.targetInfos?.length || 0} 个 target:`)
      for (const t of targets.targetInfos || []) {
        console.log(`  ${t.type}: ${t.url.substring(0, 150)}`)
      }
    } else {
      console.log('  ❌ 无法获取 CDP Session')
    }
  } catch (e: any) {
    console.log(`  ❌ ${e.message}`)
  }

  // 试试通过低层级 CDP 连接
  console.log('\n[3] 尝试直接 CDP WebSocket 连接...')
  try {
    const wsUrl = CDP_ENDPOINT.replace('http://', 'ws://') + '/devtools/browser'
    const { default: WebSocket } = await import('ws')

    const ws = new WebSocket(wsUrl)
    const msgId = 1

    ws.on('open', () => {
      ws.send(JSON.stringify({ id: msgId, method: 'Target.getTargets' }))
    })

    ws.on('message', (data: any) => {
      const msg = JSON.parse(data.toString())
      if (msg.id === msgId && msg.result) {
        console.log(`  共 ${msg.result.targetInfos?.length || 0} 个 target:`)
        for (const t of msg.result.targetInfos || []) {
          console.log(`    id:${t.targetId} ${t.type}: ${t.url.substring(0, 200)}`)
        }
        ws.close()
      }
    })

    await new Promise<void>((resolve) => {
      ws.on('close', () => resolve())
      setTimeout(() => { ws.close(); resolve() }, 5000)
    })
  } catch (e: any) {
    console.log(`  ❌ ${e.message}`)
  }

  // 最终检查：能否通过 renderer 获取 compass 页面信息
  console.log('\n[4] 通过 renderer 查看 compass 状态...')
  const renderer = browser.contexts()[0]?.pages()[0]
  if (renderer) {
    const compassDebug = await renderer.evaluate(() => {
      try {
        const raw = localStorage.getItem('monitor-storage')
        if (!raw) return { error: '无数据' }
        const state = JSON.parse(raw).state || JSON.parse(raw)
        return {
          historyCount: state.history?.length || 0,
          lastHistory: (state.history || []).slice(-1).map((h: any) => ({
            hostName: h.hostName,
            hasTrade: !!h.tradeStats,
            hasTraffic: !!h.trafficStats,
            hasConversion: !!h.conversionStats,
            tradeOrders: h.tradeStats?.totalOrders || 0,
            tradeGMV: h.tradeStats?.totalGMV || 0,
          }))[0],
        }
      } catch (e: any) { return { error: e.message } }
    })
    console.log(`  ${JSON.stringify(compassDebug, null, 2)}`)
  }

  await browser.close()
  console.log('\n  检查结束')
}

main().catch(err => {
  console.error('\n❌ 异常:', err)
  process.exit(1)
})
