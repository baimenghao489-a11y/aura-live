import type { Page, Response } from 'playwright'
import { sleep } from '#/utils'
import { createLogger } from '#/logger'
import windowManager from '#/windowManager'
import { IPC_CHANNELS } from 'shared/ipcChannels'
import type { ICommentListener } from '../IPlatform'
import { MonitorManager } from '#/monitor/MonitorManager'
import { SELECTORS, URLS } from './constant'

const logger = createLogger('CompassListener')

export class ControlListener implements ICommentListener {
  readonly _isCommentListener = true

  private isRunning = false
  private handleComment: (comment: DouyinLiveMessage) => void = () => {}
  constructor(private page: Page) {
    this.handleResponse = this.handleResponse.bind(this)
  }

  startCommentListener(onComment: (comment: DouyinLiveMessage) => void) {
    this.handleComment = onComment
    this.page.on('response', this.handleResponse)
    this.keepPageRunning()
  }

  stopCommentListener() {
    this.page.off('response', this.handleResponse)
  }

  private async handleResponse(response: Response) {
    const url = response.url()
    if (url.includes('comment/info?')) {
      const body = await response.json()
      for (const comment of body.data.comment_infos) {
        const commentData: DouyinLiveMessage = {
          msg_id: comment.comment_id,
          nick_name: comment.nick_name,
          content: comment.content,
          msg_type: 'comment',
          time: Date.now(),
        }
        this.handleComment(commentData)
      }
    }
  }

  private async keepPageRunning() {
    if (!this.isRunning) return
    // 检查是否弹出了保护窗口
    for (const selector of Object.values(SELECTORS.overlays)) {
      const element = await this.page.$(selector)
      if (element) {
        await element.dispatchEvent('click')
      }
    }
    // 有新评论的话点击评论按钮
    const newCommentButton = await this.page.$(SELECTORS.NEW_COMMENT_LABEL)
    if (newCommentButton) {
      await newCommentButton.dispatchEvent('click')
    }

    await sleep(3000)
    this.keepPageRunning()
  }

  getCommentListenerPage(): Page {
    return this.page
  }
}

interface CompassMessageResponse {
  data: {
    messages: {
      // 评论
      comment: CommentMessage[] | null
      // 进入直播间
      room_enter?: RoomEnterMessage[]
      // 点赞
      room_like?: RoomLikeMessage[]
      // 加入品牌会员
      subscribe_merchant_brand_vip?: SubscribeMerchantBrandVipMessage[]
      // 关注
      room_follow?: RoomFollowMessage[]
      // 加入粉丝团
      ecom_fansclub_participate?: EcomFansclubParticipateMessage[]
    }
  }
}

interface LiveOrderResponse {
  data: {
    item_num: number
    nick_name: string
    order_id: string
    order_status: number // 已知： 3 -> 已支付          0 -> 已下单
    order_ts: number
    product_id: string
    product_title: string
    price?: number
  }[]
  msg: string
}

export class CompassListener implements ICommentListener {
  readonly _isCommentListener = true

  protected compassPage: Page | undefined
  private handleComment: (comment: DouyinLiveMessage) => void = () => {}
  private orderBuffer: LiveOrderMessage[] = []
  private trafficBuffer: LiveTrafficStats[] = []
  private conversionBuffer: LiveConversionStats[] = []
  private onRealtimeData: ((data: {
    trafficStats?: LiveTrafficStats
    conversionStats?: LiveConversionStats
  }) => void) | null = null
  private realtimePushTimer: ReturnType<typeof setInterval> | null = null
  private monitorTargetId: string = ''
  constructor(
    private platform: 'buyin' | 'douyin',
    protected page: Page,
    targetId?: string,
  ) {
    if (targetId) this.monitorTargetId = targetId
  }

  setMonitorTargetId(targetId: string): void {
    this.monitorTargetId = targetId
  }

  setOnRealtimeData(callback: typeof this.onRealtimeData): void {
    this.onRealtimeData = callback
  }

  getCollectedOrders(): LiveTradeStats {
    const orders = this.orderBuffer
    const productMap = new Map<string, ProductSaleStat>()
    let totalOrders = 0
    let paidOrders = 0
    let totalGMV = 0
    let paidGMV = 0

    for (const order of orders) {
      const price = (order as any).price || 0
      const stat = productMap.get(order.product_id) || {
        productId: order.product_id,
        productTitle: order.product_title,
        price,
        quantity: 0,
        amount: 0,
        paidQuantity: 0,
        paidAmount: 0,
      }
      stat.quantity += 1
      stat.amount += price
      totalOrders += 1
      totalGMV += price
      if (order.order_status === '已付款') {
        stat.paidQuantity += 1
        stat.paidAmount += price
        paidOrders += 1
        paidGMV += price
      }
      productMap.set(order.product_id, stat)
    }

    return {
      totalOrders,
      paidOrders,
      totalGMV,
      paidGMV,
      productStats: Array.from(productMap.values()),
      orders,
    }
  }

  getCollectedTraffic(): LiveTrafficStats | null {
    if (this.trafficBuffer.length === 0) return null
    return this.trafficBuffer[this.trafficBuffer.length - 1]
  }

  getCollectedConversion(): LiveConversionStats | null {
    if (this.conversionBuffer.length === 0) return null
    return this.conversionBuffer[this.conversionBuffer.length - 1]
  }

  clearCollectedOrders(): void {
    this.orderBuffer = []
  }

  clearCollectedStats(): void {
    this.trafficBuffer = []
    this.conversionBuffer = []
  }

  protected async connectCompass() {
    const getLiveRoomId = () => {
      return new Promise<string>((resolve, reject) => {
        const page = this.page
        const handleResponse = async (response: Response) => {
          const url = response.url()
          if (url.includes('promotions_v2?')) {
            const resData = await response.json()
            const roomId = resData?.data?.room_id
            if (roomId) {
              page.off('response', handleResponse)
              logger.info(`获取直播间ID: ${roomId}`)
              resolve(roomId)
            }
          }
        }
        page.on('response', handleResponse)
        setTimeout(() => {
          page.off('response', handleResponse)
          reject(new Error('找不到直播间 ID，可能直播间已关闭'))
        }, 10000)
      })
    }

    const liveRoomId = await getLiveRoomId()

    const browserContext = this.page.context()
    this.compassPage = await browserContext.newPage()
    logger.info('已创建新页面')

    // 创建页面后立即附加 response 监听，避免遗漏页面加载时的首次数据请求
    this.listenResponse()

    // 第一步：访问罗盘首页
    const indexUrl = this.platform === 'douyin'
      ? URLS.DOUYIN_COMPASS_INDEX_PREFIX
      : URLS.BUYIN_COMPASS_INDEX_PREFIX
    logger.info(`1/4 访问罗盘首页: ${indexUrl}`)
    await this.compassPage.goto(indexUrl)
    logger.info('等待登录...')

    // 等待罗盘自动登录
    await this.compassPage.waitForSelector(SELECTORS.COMPASS_LOGGED_IN)
    logger.info('✅ 登录成功')

    // 第二步：访问直播概览页
    const overviewUrl = this.platform === 'douyin'
      ? URLS.DOUYIN_COMPASS_LIVE_OVERVIEW
      : URLS.BUYIN_COMPASS_LIVE_OVERVIEW
    logger.info(`2/4 访问直播概览: ${overviewUrl}`)
    await this.compassPage.goto(overviewUrl)

    // 第三步：进入大屏
    const screenUrl = `${
      this.platform === 'douyin'
        ? URLS.DOUYIN_COMPASS_SCREEN_WITH_LIVE_ROOM_ID
        : URLS.BUYIN_COMPASS_SCREEN_WITH_LIVE_ROOM_ID
    }${liveRoomId}&live_app_id=2079&source=compass-live-overview`
    logger.info(`3/4 进入大屏: ${screenUrl}`)
    await this.compassPage.goto(screenUrl)

    // 第四步：检查大屏页面状态
    const screenStatus = await this.compassPage.evaluate(() => ({
      url: window.location.href,
      title: document.title,
      bodyPreview: document.body?.innerText?.substring(0, 200) || '',
    }))
    logger.info(`4/4 大屏页面状态: URL=${screenStatus.url}`)
    logger.info(`  标题: ${screenStatus.title}`)

    // 尝试删除直播画面，减少不必要的资源占用（新版大屏可能没有 video）
    this.compassPage.locator('video').evaluate(el => {
      const video = el as HTMLVideoElement
      setTimeout(() => {
        video.pause()
        video.removeAttribute('src')
        video.load()
        video.remove()
      }, 3000)
    }).catch(() => {})
  }

  private listenResponse() {
    const handleResponse = async (response: Response) => {
      try {
        const url = response.url()
        if (!url.includes('compass.jinritemai.com') || url.includes('.js') || url.includes('.css') || url.includes('favicon') || url.includes('sif.js')) return

        const path = url.replace(/\?.*$/, '').replace(/.*compass\.jinritemai\.com/, '')

        // 旧版 API（兼容）
        if (url.includes('message?')) {
          const data: CompassMessageResponse = await response.json()
          this.handleMessageResponse(data)
        } else if (url.includes('live_order_stream?')) {
          const data: LiveOrderResponse = await response.json()
          logger.info(`📦 旧版订单: ${data.data?.length || 0}条`)
          this.handleLiveOrderResponse(data)
        } else if (url.includes('screen/realtime/overview')) {
          const data = await response.json()
          this.handleOverviewData(data)
        } else if (url.includes('screen/realtime/traffic')) {
          const data = await response.json()
          this.handleTrafficData(data)
        }

        // 新版 API
        const normalizedPath = path.replace(/^\/api\//, '/compass_api/')
        if (normalizedPath.includes('/live_screen/core_data')) {
          const data = await response.json()
          this.handleCoreData(data)
        } else if (normalizedPath.includes('/live_screen/five_min_data')) {
          const data = await response.json()
          this.handleFiveMinData(data)
        } else if (normalizedPath.includes('/live_screen/product')) {
          const data = await response.json()
          this.handleProductData(data)
        } else if (normalizedPath.includes('/live_screen/live_base_info')) {
          const data = await response.json()
          this.handleLiveBaseInfo(data)
        } else if (normalizedPath.includes('/live_screen/') || normalizedPath.includes('/live_overview/') || normalizedPath.includes('/live_list/')) {
          const data = await response.json().catch(() => ({}))
          logger.info(`📡 [${path}]: ${JSON.stringify(data).substring(0, 300)}`)
        }
      } catch {
        // 忽略解析异常
      }
    }

    this.compassPage?.on('response', handleResponse)
  }

  private handleCoreData(data: any) {
    const coreData = data?.data?.core_data
    if (!Array.isArray(coreData) || coreData.length === 0) return

    let payAmt = 0
    let orderCount = 0
    let gpm = 0
    let viewUv = 0
    let orderConversionRate = 0

    for (const item of coreData) {
      const name = item.index_name
      const rawValue = item.value?.value ?? item.current_value ?? item.index_value ?? 0
      const numValue = typeof rawValue === 'number' ? rawValue : 0

      if (name === 'pay_amt') payAmt = numValue
      else if (name === 'order_count') orderCount = numValue
      else if (name === 'gpm') gpm = numValue
      else if (name === 'view_uv') viewUv = numValue
      else if (name === 'order_convert_rate') orderConversionRate = numValue
    }

    if (payAmt > 0 || orderCount > 0) {
      const order: LiveOrderMessage = {
        msg_type: 'live_order',
        nick_name: '',
        msg_id: `core_${Date.now()}`,
        order_status: orderCount > 0 ? '已付款' : '未知状态',
        order_ts: Date.now(),
        product_id: '',
        product_title: `汇总-${orderCount}单`,
        price: payAmt,
      }
      this.orderBuffer.push(order)
    }

    const conversion: LiveConversionStats = {
      uvValue: viewUv > 0 ? payAmt / viewUv : 0,
      fanGMVRatio: 0,
      fanBuyerCount: 0,
      avgOrderPrice: orderCount > 0 ? payAmt / orderCount : 0,
      orderConversionRate: orderConversionRate > 0 ? orderConversionRate : (viewUv > 0 ? orderCount / viewUv : 0),
    }
    this.conversionBuffer.push(conversion)
  }

  private handleFiveMinData(data: any) {
    const cards = data?.data?.card
    if (!Array.isArray(cards)) return

    let payAmt = 0
    let orderCount = 0

    for (const card of cards) {
      const name = card.index_name
      const value = card.change_value?.value ?? card.value?.value ?? 0
      if (name === 'pay_amt') payAmt = typeof value === 'number' ? value : 0
      else if (name === 'order_count') orderCount = typeof value === 'number' ? value : 0
    }

    if (payAmt > 0 || orderCount > 0) {
      const order: LiveOrderMessage = {
        msg_type: 'live_order',
        nick_name: '',
        msg_id: `5min_${Date.now()}`,
        order_status: orderCount > 0 ? '已付款' : '未知状态',
        order_ts: Date.now(),
        product_id: '',
        product_title: `近5分钟-${orderCount}单`,
        price: payAmt,
      }
      this.orderBuffer.push(order)
    }
  }

  private handleProductData(data: any) {
    const productList = data?.data?.product_list
    if (!Array.isArray(productList) || productList.length === 0) return

    for (const product of productList) {
      const order: LiveOrderMessage = {
        msg_type: 'live_order',
        nick_name: '',
        msg_id: product.product_id?.toString() || '',
        order_status: '已下单',
        order_ts: Date.now(),
        product_id: product.product_id?.toString() || '',
        product_title: product.product_name || product.title || '',
        price: product.price ?? 0,
      }
      this.orderBuffer.push(order)
    }
  }

  private handleLiveBaseInfo(data: any) {
    const info = data?.data
    if (!info) return
  }

  private handleOverviewData(data: any) {
    const overview = data?.data
    if (!overview) return
    const conversion: LiveConversionStats = {
      uvValue: overview.uv_value ?? 0,
      fanGMVRatio: overview.fan_gmv_ratio ?? 0,
      fanBuyerCount: overview.fan_buyer_count ?? 0,
      avgOrderPrice: overview.avg_order_price ?? 0,
      orderConversionRate: overview.order_conversion_rate ?? 0,
    }
    this.conversionBuffer.push(conversion)
  }

  private handleTrafficData(data: any) {
    const traffic = data?.data?.traffic
    if (!traffic) return
    const stats: LiveTrafficStats = {
      totalPV: traffic.pv ?? 0,
      feedPV: traffic.feed_pv ?? 0,
      feedRatio: traffic.feed_ratio ?? 0,
      squarePV: traffic.square_pv ?? 0,
      squareRatio: traffic.square_ratio ?? 0,
      searchPV: traffic.search_pv ?? 0,
      searchRatio: traffic.search_ratio ?? 0,
      videoPV: traffic.video_pv ?? 0,
      videoRatio: traffic.video_ratio ?? 0,
      otherPV: traffic.other_pv ?? 0,
      otherRatio: traffic.other_ratio ?? 0,
    }
    this.trafficBuffer.push(stats)
  }

  private handleMessageResponse(data: CompassMessageResponse) {
    if (!data.data?.messages) return
    for (const messages of Object.values(data.data.messages)) {
      if (!messages) continue
      for (const message of messages) {
        const comment = { ...message, time: Date.now() }
        this.handleComment(comment)
      }
    }
  }

  private handleLiveOrderResponse(data: LiveOrderResponse) {
    const messages: LiveOrderMessage[] = data.data.map(item => {
      let order_status: LiveOrderMessage['order_status'] = '未知状态'
      if (item.order_status <= 1) {
        order_status = '已下单'
      } else if (item.order_status === 3) {
        order_status = '已付款'
      }
      return {
        msg_type: 'live_order',
        msg_id: `${item.order_id}#${item.order_status}`,
        nick_name: item.nick_name,
        order_status,
        order_ts: item.order_ts,
        product_id: item.product_id,
        product_title: item.product_title,
        price: item.price,
      }
    })
    for (const message of messages) {
      const comment = {
        ...message,
        time: Date.now(),
      }
      this.orderBuffer.push(comment)
      this.handleComment(comment)
    }
  }

  async startCommentListener(onComment: (comment: DouyinLiveMessage) => void) {
    this.handleComment = onComment
    this.clearCollectedOrders()
    this.clearCollectedStats()
    await this.connectCompass()
    this.startRealtimePush()
  }

  stopCommentListener() {
    this.stopRealtimePush()
    this.emitSnapshot()
    this.compassPage?.removeAllListeners('response')
    this.compassPage?.close()
  }

  private startRealtimePush() {
    this.stopRealtimePush()
    this.realtimePushTimer = setInterval(() => {
      const trafficStats = this.getCollectedTraffic()
      const conversionStats = this.getCollectedConversion()
      this.emitSnapshot()
      if (!trafficStats && !conversionStats) return
      const data = { trafficStats: trafficStats ?? undefined, conversionStats: conversionStats ?? undefined }
      if (this.onRealtimeData) {
        this.onRealtimeData(data)
      }
      windowManager.send(IPC_CHANNELS.tasks.monitor.compassRealtimeData, data)
    }, 10000)
  }

  private emitSnapshot() {
    const trafficStats = this.getCollectedTraffic()
    const conversionStats = this.getCollectedConversion()
    const hasData = !!trafficStats || !!conversionStats || this.orderBuffer.length > 0
    if (!hasData) return

    MonitorManager.saveCompassSnapshot(this.monitorTargetId || '__global__', {
      tradeStats: this.getCollectedOrders(),
      trafficStats: trafficStats ?? undefined,
      conversionStats: conversionStats ?? undefined,
    })
  }

  private stopRealtimePush() {
    if (this.realtimePushTimer) {
      clearInterval(this.realtimePushTimer)
      this.realtimePushTimer = null
    }
  }

  getCommentListenerPage(): Page {
    return this.compassPage ?? this.page
  }
}
