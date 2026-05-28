import type { Page, Response } from 'playwright'
import { sleep } from '#/utils'
import windowManager from '#/windowManager'
import { IPC_CHANNELS } from 'shared/ipcChannels'
import type { ICommentListener } from '../IPlatform'
import { SELECTORS, URLS } from './constant'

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
              // this.logger.debug(`获取直播间 ID成功: ${roomId}`)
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

    await this.compassPage.goto(
      this.platform === 'douyin'
        ? URLS.DOUYIN_COMPASS_INDEX_PREFIX
        : URLS.BUYIN_COMPASS_INDEX_PREFIX,
    )
    // this.logger.debug('正在尝试登录电商罗盘')
    // 等待罗盘自动登录
    await this.compassPage.waitForSelector(SELECTORS.COMPASS_LOGGED_IN)
    // this.logger.debug('登录成功，正在进入大屏')
    // 再进入大屏
    await this.compassPage.goto(
      `${
        this.platform === 'douyin'
          ? URLS.DOUYIN_COMPASS_SCREEN_WITH_LIVE_ROOM_ID
          : URLS.BUYIN_COMPASS_SCREEN_WITH_LIVE_ROOM_ID
      }${liveRoomId}`,
    )
    // 删除中间的直播画面，减少不必要的资源占用
    this.compassPage.locator('video').evaluate(el => {
      const video = el as HTMLVideoElement
      // 删太快也不行，找不到更好的方法之前只能死等一会了
      setTimeout(() => {
        video.pause()
        video.removeAttribute('src')
        video.load()
        video.remove()
      }, 3000)
    })
    // this.logger.debug('大屏进入成功')
  }

  private listenResponse() {
    const handleResponse = async (response: Response) => {
      try {
        const url = response.url()
        if (url.includes('message?')) {
          const data: CompassMessageResponse = await response.json()
          this.handleMessageResponse(data)
        } else if (url.includes('live_order_stream?')) {
          const data: LiveOrderResponse = await response.json()
          this.handleLiveOrderResponse(data)
        } else if (url.includes('screen/realtime/overview')) {
          const data = await response.json()
          this.handleOverviewData(data)
        } else if (url.includes('screen/realtime/traffic')) {
          const data = await response.json()
          this.handleTrafficData(data)
        }
      } catch {
        // 忽略解析异常，某些 API 响应可能不符合预期格式
      }
    }

    this.compassPage?.on('response', handleResponse)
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
    this.listenResponse()
    this.startRealtimePush()
  }

  stopCommentListener() {
    this.stopRealtimePush()
    this.compassPage?.removeAllListeners('response')
    this.compassPage?.close()
  }

  private startRealtimePush() {
    this.stopRealtimePush()
    this.realtimePushTimer = setInterval(() => {
      const trafficStats = this.getCollectedTraffic()
      const conversionStats = this.getCollectedConversion()
      if (!trafficStats && !conversionStats) return
      const data = { trafficStats: trafficStats ?? undefined, conversionStats: conversionStats ?? undefined }
      if (this.onRealtimeData) {
        this.onRealtimeData(data)
      }
      windowManager.send(IPC_CHANNELS.tasks.monitor.compassRealtimeData, data)
    }, 10000)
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
