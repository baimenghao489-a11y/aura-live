import type { Page, Response } from 'playwright'
import { sleep } from '#/utils'
import { createLogger } from '#/logger'
import windowManager from '#/windowManager'
import { IPC_CHANNELS } from 'shared/ipcChannels'
import type { ICommentListener } from '../IPlatform'
import { MonitorManager } from '#/monitor/MonitorManager'
import { SELECTORS, URLS } from './constant'
import * as snapshotDao from '#/database/dao/snapshotDao'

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
  private paidTrafficBuffer: LivePaidTrafficStats[] = []
  private onRealtimeData: ((data: {
    trafficStats?: LiveTrafficStats
    conversionStats?: LiveConversionStats
    paidTrafficStats?: LivePaidTrafficStats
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

  getCollectedPaidTraffic(): LivePaidTrafficStats | null {
    if (this.paidTrafficBuffer.length === 0) return null
    return this.paidTrafficBuffer[this.paidTrafficBuffer.length - 1]
  }

  clearCollectedOrders(): void {
    this.orderBuffer = []
  }

  clearCollectedStats(): void {
    this.trafficBuffer = []
    this.conversionBuffer = []
    this.paidTrafficBuffer = []
  }

  protected async connectCompass() {
    const getLiveRoomId = () => {
      return new Promise<string>((resolve, reject) => {
        const page = this.page
        let resolved = false
        const handleResponse = async (response: Response) => {
          if (resolved) return
          const url = response.url()
          try {
            // 方式1: 从 promotions_v2 获取（原有逻辑）
            if (url.includes('promotions_v2?')) {
              const resData = await response.json()
              const roomId = resData?.data?.room_id
              if (roomId) {
                resolved = true
                page.off('response', handleResponse)
                logger.info(`获取直播间ID(promotions_v2): ${roomId}`)
                resolve(roomId)
              }
            }
            // 方式2: 从 live_list/realtime 获取（备选，更可靠）
            else if (url.includes('live_list/realtime') || url.includes('live/realtime')) {
              const resData = await response.json()
              const cardList = resData?.data?.card_list
              if (Array.isArray(cardList) && cardList.length > 0) {
                // 找正在直播的房间
                const liveCard = cardList.find((c: any) => c.author?.in_living === true)
                const roomId = liveCard?.live_room_id || liveCard?.author?.room_id
                if (roomId) {
                  resolved = true
                  page.off('response', handleResponse)
                  logger.info(`获取直播间ID(live_list/realtime): ${roomId}`)
                  resolve(String(roomId))
                }
              }
            }
          } catch { /* 忽略解析异常 */ }
        }
        page.on('response', handleResponse)
        setTimeout(() => {
          if (!resolved) {
            page.off('response', handleResponse)
            reject(new Error('找不到直播间 ID，可能直播间已关闭'))
          }
        }, 15000)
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

    // 第五步：主动请求大屏各模块数据（无需手动点击Tab）
    await this.fetchCompassModules(liveRoomId)
  }

  /**
   * 主动点击大屏各Tab，触发页面自身请求所有模块数据
   * 利用 Playwright 点击页面元素，由页面JS自行生成签名参数发请求
   * listenResponse 会拦截所有响应并解析入库
   */
  private async fetchCompassModules(_liveRoomId: string) {
    if (!this.compassPage) return

    logger.info('5/4 点击大屏Tab触发数据请求...')

    try {
      // 等待大屏主要内容加载
      await this.compassPage.waitForTimeout(3000)

      // 查找并点击大屏上的Tab按钮
      // 大屏的Tab通常是带有特定文字的元素
      const tabTexts = ['流量分析', '综合趋势']

      for (const tabText of tabTexts) {
        try {
          // 尝试多种选择器策略
          const tabLocator = this.compassPage.locator(`text="${tabText}"`).first()
          const isVisible = await tabLocator.isVisible().catch(() => false)
          if (isVisible) {
            await tabLocator.click()
            logger.info(`📊 已点击Tab: ${tabText}`)
            // 等待Tab数据请求完成
            await this.compassPage.waitForTimeout(2000)
          } else {
            logger.info(`📊 Tab "${tabText}" 不可见，跳过`)
          }
        } catch (err) {
          logger.warn(`📊 点击Tab "${tabText}" 失败: ${err}`)
        }
      }

      // 点击完Tab后切回第一个Tab（概况）
      try {
        const firstTab = this.compassPage.locator('text="概况"').first()
        const isVisible = await firstTab.isVisible().catch(() => false)
        if (isVisible) {
          await firstTab.click()
          logger.info('📊 已切回概况Tab')
        }
      } catch { /* 忽略 */ }

      logger.info('✅ 大屏Tab点击完成')
    } catch (err) {
      logger.warn(`📊 点击大屏Tab异常: ${err}`)
    }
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
        } else if (normalizedPath.includes('/live_screen/ads') || normalizedPath.includes('/live_screen/paid') || normalizedPath.includes('/live_screen/invest')) {
          // 投放/付费流量数据 API
          const data = await response.json()
          this.handlePaidTrafficData(data, normalizedPath)
        } else if (normalizedPath.includes('/live_screen/blend_trend')) {
          // 混合趋势 API（含投放数据）
          const data = await response.json()
          this.handleBlendTrendData(data)
        } else if (normalizedPath.includes('/live_screen/search_warn')) {
          // 投放预警 API（含 ad_roi_info）
          const data = await response.json()
          this.handleSearchWarnData(data)
        } else if (normalizedPath.includes('/live_screen/flow_distribution')) {
          // 流量分布 API（各渠道占比/成交数据）
          const data = await response.json()
          this.handleFlowDistributionData(data)
        } else if (normalizedPath.includes('/live_screen/flow_trend')) {
          // 流量趋势 API（付费/自然流量时序）
          const data = await response.json()
          this.handleFlowTrendData(data)
        } else if (normalizedPath.includes('/live_screen/') || normalizedPath.includes('/live_overview/') || normalizedPath.includes('/live_list/')) {
          const data = await response.json().catch(() => ({}))
          // 调试日志：检测投放相关字段
          const dataStr = JSON.stringify(data)
          if (dataStr.includes('paid_ratio') || dataStr.includes('cost') || dataStr.includes('roi') || dataStr.includes('ads') || dataStr.includes('invest') || dataStr.includes('paid_pv') || dataStr.includes('direct_gmv')) {
            logger.info(`� [投放数据候选项] ${path}: ${dataStr.substring(0, 800)}`)
          } else {
            logger.info(`📡 [${path}]: ${dataStr.substring(0, 300)}`)
          }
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
    let statCost = 0
    let payUcnt = 0
    let currentCnt = 0
    let watchCntShowRatio = 0
    let avgWatchDuration = 0
    let payComboCnt = 0
    let useCouponPayAmt = 0
    let newPayAmt = 0

    for (const item of coreData) {
      const name = item.index_name
      const rawValue = item.value?.value ?? item.current_value ?? item.index_value ?? 0
      const numValue = typeof rawValue === 'number' ? rawValue : 0

      if (name === 'pay_amt') payAmt = numValue
      else if (name === 'order_count' || name === 'pay_cnt') orderCount = numValue
      else if (name === 'gpm') gpm = numValue
      else if (name === 'view_uv') viewUv = numValue
      else if (name === 'order_convert_rate') orderConversionRate = numValue
      else if (name === 'stat_cost') statCost = numValue
      else if (name === 'pay_ucnt') payUcnt = numValue
      else if (name === 'current_cnt') currentCnt = numValue
      else if (name === 'watch_cnt_show_ratio') watchCntShowRatio = numValue
      else if (name === 'avg_watch_duration') avgWatchDuration = numValue
      else if (name === 'pay_combo_cnt') payComboCnt = numValue
      else if (name === 'use_coupon_pay_amt') useCouponPayAmt = numValue
      else if (name === 'new_pay_amt') newPayAmt = numValue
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
      payAmt,
      payCnt: orderCount,
      payUcnt,
      gpm,
      viewUv,
      onlineUserCnt: currentCnt,
      viewingRate: watchCntShowRatio,
      interactionRate: 0,
      perCapitaViewingTime: avgWatchDuration,
      attentionRate: 0,
      incrFansCnt: 0,
      commentCnt: 0,
      newPayAmt,
    }
    this.conversionBuffer.push(conversion)

    // 投放消耗从 core_data 的 stat_cost 字段获取
    if (statCost > 0) {
      const existing = this.paidTrafficBuffer.length > 0 ? this.paidTrafficBuffer[this.paidTrafficBuffer.length - 1] : null
      if (existing) {
        existing.cost = statCost
      } else {
        this.paidTrafficBuffer.push({
          paidPV: 0,
          paidRatio: 0,
          cost: statCost,
          directGMV: 0,
          directROI: 0,
          overallROI: 0,
        })
      }
      logger.info(`📊 core_data 投放消耗: stat_cost=${statCost}`)
    }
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
      payAmt: overview.pay_amt ?? 0,
      payCnt: overview.pay_cnt ?? 0,
      payUcnt: overview.pay_ucnt ?? 0,
      gpm: overview.gpm ?? 0,
      viewUv: overview.view_uv ?? 0,
      onlineUserCnt: overview.online_user_cnt ?? 0,
      viewingRate: overview.viewing_rate ?? 0,
      interactionRate: overview.interaction_rate ?? 0,
      perCapitaViewingTime: overview.per_capita_viewing_time ?? 0,
      attentionRate: overview.attention_rate ?? 0,
      incrFansCnt: overview.incr_fans_cnt ?? 0,
      commentCnt: overview.comment_cnt ?? 0,
      newPayAmt: overview.new_pay_amt ?? 0,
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

  private handlePaidTrafficData(data: any, apiPath: string) {
    logger.info(`📊 投放数据 API [${apiPath}]: ${JSON.stringify(data).substring(0, 500)}`)

    // 旧版 API 格式：screen/realtime/overview 中可能包含付费流量
    // 新版 API 格式：/live_screen/ads 或 /live_screen/paid_traffic 等
    const d = data?.data

    // 尝试多种可能的数据结构
    // 结构1: data.data 直接包含字段
    // 结构2: data.data.ads / data.data.paid_traffic 包含字段
    // 结构3: data.data.card 数组（类似 five_min_data 格式）
    let paidPV = 0
    let paidRatio = 0
    let cost = 0
    let directGMV = 0
    let directROI = 0
    let overallROI = 0

    if (Array.isArray(d?.card)) {
      // 类似 five_min_data 的卡片结构
      for (const card of d.card) {
        const name = card.index_name ?? card.name ?? ''
        const value = card.change_value?.value ?? card.value?.value ?? card.value ?? 0
        const numValue = typeof value === 'number' ? value : 0

        if (name === 'paid_ratio' || name === 'ads_ratio') paidRatio = numValue
        else if (name === 'paid_pv' || name === 'ads_pv') paidPV = numValue
        else if (name === 'cost' || name === 'ads_cost' || name === 'invest_cost') cost = numValue
        else if (name === 'direct_gmv' || name === 'ads_gmv') directGMV = numValue
        else if (name === 'direct_roi' || name === 'ads_roi') directROI = numValue
        else if (name === 'overall_roi' || name === 'total_roi') overallROI = numValue
      }
    } else {
      // 扁平结构
      const source = d?.ads ?? d?.paid_traffic ?? d?.invest ?? d
      paidPV = source?.paid_pv ?? source?.ads_pv ?? 0
      paidRatio = source?.paid_ratio ?? source?.ads_ratio ?? 0
      cost = source?.cost ?? source?.ads_cost ?? source?.invest_cost ?? 0
      directGMV = source?.direct_gmv ?? source?.ads_gmv ?? 0
      directROI = source?.direct_roi ?? source?.ads_roi ?? 0
      overallROI = source?.overall_roi ?? source?.total_roi ?? 0
    }

    // 只在有实际数据时才入库
    if (cost > 0 || paidPV > 0 || paidRatio > 0) {
      const stats: LivePaidTrafficStats = {
        paidPV,
        paidRatio,
        cost,
        directGMV,
        directROI,
        overallROI,
      }
      this.paidTrafficBuffer.push(stats)
      logger.info(`✅ 投放数据已采集: 耗费=${cost}, 付费占比=${paidRatio}%, ROI=${overallROI}`)
    }
  }

  private handleBlendTrendData(data: any) {
    const groups = data?.data?.blend_trend_index_group
    if (!Array.isArray(groups)) return

    // 打印所有分组和指标名
    const groupSummary = groups.map((g: any) => ({
      group: g.group_name,
      display: g.group_display,
      indices: (g.index_list || []).map((i: any) => i.index_name),
    }))
    logger.info(`📊 blend_trend 分组: ${JSON.stringify(groupSummary)}`)

    // 从 blend_trend_data 提取最新时序值（如果有）
    const trendData = data?.data?.blend_trend_data
    if (trendData) {
      logger.info(`📊 blend_trend_data 类型=${typeof trendData}, 前300字: ${JSON.stringify(trendData).substring(0, 300)}`)
    }

    // 从投放分组 ad_indicator 中提取
    let paidPV = 0
    let paidRatio = 0
    let cost = 0
    let directGMV = 0
    let directROI = 0
    let overallROI = 0

    for (const group of groups) {
      const groupName = (group.group_name || '').toLowerCase()
      const groupDisplay = (group.group_display || '').toLowerCase()

      // 投放指标分组
      if (groupName.includes('ad_indicator') || groupDisplay.includes('投放')) {
        const indices = group.index_list || []
        for (const idx of indices) {
          const name = (idx.index_name || '').toLowerCase()
          const value = idx.latest_value ?? idx.value?.value ?? idx.current_value ?? 0
          const numValue = typeof value === 'number' ? value : (typeof value === 'string' ? parseFloat(value) || 0 : 0)

          if (name === 'stat_cost' || name.includes('cost')) cost = numValue
          else if (name.includes('paid_ratio') || name.includes('ads_ratio')) paidRatio = numValue
          else if (name.includes('paid_pv') || name.includes('paid_ucnt') || name.includes('ads_pv')) paidPV = numValue
          else if (name.includes('direct_gmv') || name.includes('ads_gmv')) directGMV = numValue
          else if (name.includes('direct_roi') || name.includes('ads_roi')) directROI = numValue
          else if (name.includes('overall_roi') || name.includes('total_roi')) overallROI = numValue

          logger.info(`  投放指标: ${idx.index_name}(${idx.index_display}) = ${JSON.stringify(value).substring(0, 100)}`)
        }
      }
    }

    // 从 search_warn 的 ad_roi_info 补充 ROI（如果有的话）
    const adRoiInfo = data?.data?.ad_roi_info
    if (adRoiInfo) {
      logger.info(`📊 ad_roi_info: ${JSON.stringify(adRoiInfo).substring(0, 300)}`)
    }

    // 始终入库（即使为0，说明该直播间无投放）
    const stats: LivePaidTrafficStats = {
      paidPV,
      paidRatio,
      cost,
      directGMV,
      directROI,
      overallROI,
    }
    this.paidTrafficBuffer.push(stats)
    if (cost > 0 || paidPV > 0) {
      logger.info(`✅ blend_trend 投放数据已采集: 耗费=${cost}, 付费占比=${paidRatio}%, ROI=${overallROI}`)
    } else {
      logger.info(`📊 blend_trend 投放数据: 无投放 (stat_cost=0)`)
    }
  }

  private handleSearchWarnData(data: any) {
    const adRoiInfo = data?.data?.ad_roi_info
    if (!adRoiInfo) return

    logger.info(`📊 search_warn ad_roi_info: ${JSON.stringify(adRoiInfo).substring(0, 500)}`)

    // ad_roi_info 可能在有投放时包含 ROI 相关数据
    // 目前观察到 start_time=0, version=0 表示无投放
    if (adRoiInfo.start_time > 0) {
      logger.info(`📊 检测到投放数据! ad_roi_info: ${JSON.stringify(adRoiInfo)}`)
      // TODO: 解析具体 ROI 字段，等有投放数据的日志后补充
    }
  }

  private handleFlowDistributionData(data: any) {
    const d = data?.data
    if (!d) return

    // 解析自然流量渠道数据（字段可能是 { value: number } 格式）
    const naturalData: Array<{ channel_name: string; watch_ratio?: any; pay_ratio?: any; gpm?: any; pay_amt?: any }> = d.natural_data || []
    // 解析付费流量渠道数据（日志被截断，可能还有 paid_data）
    const paidData: Array<{ channel_name: string; watch_ratio?: any; pay_ratio?: any; gpm?: any; pay_amt?: any }> = d.paid_data || []

    logger.info(`📊 流量分布: 自然渠道=${naturalData.length}个, 付费渠道=${paidData.length}个`)

    // 用 flow_distribution 数据补全 trafficStats
    let feedPV = 0, feedRatio = 0
    let searchPV = 0, searchRatio = 0
    let videoPV = 0, videoRatio = 0
    let squarePV = 0, squareRatio = 0
    let otherPV = 0, otherRatio = 0
    let totalPV = 0

    for (const ch of naturalData) {
      const name = ch.channel_name
      const wr = ch.watch_ratio?.value ?? ch.watch_ratio ?? 0
      const pr = ch.pay_ratio?.value ?? ch.pay_ratio ?? 0
      // watch_ratio 是百分比格式（如 0.45 表示 45%）
      const ratio = typeof wr === 'number' ? wr * 100 : 0

      if (name === '直播推荐' || name === '推荐feed') { feedRatio = ratio }
      else if (name === '搜索') { searchRatio = ratio }
      else if (name === '短视频引流') { videoRatio = ratio }
      else if (name === '关注') { squareRatio = ratio }
      else { otherRatio += ratio }

      logger.info(`  渠道: ${name} | 观看占比=${wr} | 成交占比=${pr} | GPM=${ch.gpm?.value ?? 0} | 成交额=${ch.pay_amt?.value ?? 0}`)
    }

    // 解析付费流量数据
    let paidPV = 0, paidRatio = 0, cost = 0, directGMV = 0, directROI = 0, overallROI = 0
    for (const ch of paidData) {
      const name = ch.channel_name
      const wr = ch.watch_ratio?.value ?? ch.watch_ratio ?? 0
      const ratio = typeof wr === 'number' ? wr * 100 : 0

      if (name === '全部付费流量') { paidRatio = ratio }
      logger.info(`  付费渠道: ${name} | 观看占比=${wr} | 成交占比=${ch.pay_ratio?.value ?? 0} | GPM=${ch.gpm?.value ?? 0} | 成交额=${ch.pay_amt?.value ?? 0}`)
    }

    // 从 ad_roi_info 补充投放数据
    const adRoiInfo = d.ad_roi_info
    if (adRoiInfo && adRoiInfo.start_time > 0) {
      logger.info(`📊 flow_distribution ad_roi_info: ${JSON.stringify(adRoiInfo).substring(0, 300)}`)
    }

    // 如果 trafficBuffer 为空或数据更旧，用 flow_distribution 数据更新
    if (naturalData.length > 0 && this.trafficBuffer.length > 0) {
      const latest = this.trafficBuffer[this.trafficBuffer.length - 1]
      // 用 flow_distribution 的 ratio 数据覆盖（更精确）
      if (feedRatio > 0) latest.feedRatio = feedRatio
      if (searchRatio > 0) latest.searchRatio = searchRatio
      if (videoRatio > 0) latest.videoRatio = videoRatio
      if (squareRatio > 0) latest.squareRatio = squareRatio
      if (otherRatio > 0) latest.otherRatio = otherRatio
    }

    // 如果有付费渠道数据，也更新 paidTrafficBuffer
    if (paidRatio > 0 || paidData.length > 0) {
      if (this.paidTrafficBuffer.length > 0) {
        const latest = this.paidTrafficBuffer[this.paidTrafficBuffer.length - 1]
        if (paidRatio > 0) latest.paidRatio = paidRatio
      }
    }
  }

  private handleFlowTrendData(data: any) {
    const d = data?.data
    if (!d) return

    const channelList = d.channel_list || []
    const trends = d.trends || []

    // 打印渠道分类
    for (const ch of channelList) {
      const subs = (ch.sub_channel || []).map((s: any) => s.channel_name)
      logger.info(`📊 趋势渠道: ${ch.channel_name} → [${subs.join(', ')}]`)
    }

    // 解析趋势数据中的最新值
    if (trends.length > 0) {
      // 取最新一条趋势数据
      const latestTrends = trends.slice(-10)
      for (const t of latestTrends) {
        const name = t.display_name || t.point_name || ''
        const val = t.vertical
        const time = t.horizontal
        // 只记录付费相关的趋势数据
        if (name.includes('付费') || name.includes('千川') || name.includes('投放')) {
          logger.info(`  趋势: ${name} @ ${time} = ${val}`)
        }
      }

      // 尝试从趋势数据中提取付费流量数值
      for (const t of trends) {
        const name = (t.display_name || t.point_name || '').toLowerCase()
        if (name.includes('全部付费流量') || name.includes('paid')) {
          const paidVal = t.vertical ?? 0
          if (paidVal > 0 && this.paidTrafficBuffer.length > 0) {
            const latest = this.paidTrafficBuffer[this.paidTrafficBuffer.length - 1]
            if (latest.paidPV === 0) {
              latest.paidPV = paidVal
            }
          }
        }
      }
    }

    // ad_roi_info
    const adRoiInfo = d.ad_roi_info
    if (adRoiInfo && adRoiInfo.start_time > 0) {
      logger.info(`📊 flow_trend ad_roi_info (有投放!): ${JSON.stringify(adRoiInfo).substring(0, 500)}`)
    }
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
      const paidTrafficStats = this.getCollectedPaidTraffic()
      const tradeStats = this.getCollectedOrders()
      this.emitSnapshot()
      if (!trafficStats && !conversionStats && !paidTrafficStats) return
      const data = { trafficStats: trafficStats ?? undefined, conversionStats: conversionStats ?? undefined, paidTrafficStats: paidTrafficStats ?? undefined, tradeStats: tradeStats ?? undefined }
      if (this.onRealtimeData) {
        this.onRealtimeData(data)
      }
      windowManager.send(IPC_CHANNELS.tasks.monitor.compassRealtimeData, data)

      // 写入时序快照（每30秒一次，避免写入过于频繁）
      this.saveTimeSeriesSnapshot(trafficStats, conversionStats, paidTrafficStats)
    }, 10000)
  }

  private lastSnapshotTime = 0

  private saveTimeSeriesSnapshot(
    trafficStats: LiveTrafficStats | null,
    conversionStats: LiveConversionStats | null,
    paidTrafficStats: LivePaidTrafficStats | null,
  ) {
    const now = Date.now()
    // 每30秒写一次快照
    if (now - this.lastSnapshotTime < 30000) return
    this.lastSnapshotTime = now

    const tradeStats = this.getCollectedOrders()
    try {
      snapshotDao.insertSnapshot({
        targetId: this.monitorTargetId || '__unknown__',
        timestamp: now,
        viewerCount: null,
        likeCount: null,
        followerCount: null,
        giftAmount: null,
        commentCount: null,
        orderCount: tradeStats?.totalOrders ?? null,
        onlineCount: null,
        totalUserCount: null,
        totalPV: trafficStats?.totalPV ?? null,
        feedRatio: trafficStats?.feedRatio ?? null,
        feedPV: trafficStats?.feedPV ?? null,
        squareRatio: trafficStats?.squareRatio ?? null,
        squarePV: trafficStats?.squarePV ?? null,
        searchRatio: trafficStats?.searchRatio ?? null,
        searchPV: trafficStats?.searchPV ?? null,
        videoRatio: trafficStats?.videoRatio ?? null,
        videoPV: trafficStats?.videoPV ?? null,
        otherRatio: trafficStats?.otherRatio ?? null,
        otherPV: trafficStats?.otherPV ?? null,
        uvValue: conversionStats?.uvValue ?? null,
        payAmt: tradeStats?.paidGMV ?? null,
        payCnt: tradeStats?.paidOrders ?? null,
        gpm: conversionStats ? (conversionStats.uvValue > 0 ? conversionStats.uvValue * 100 : null) : null,
        avgOrderPrice: conversionStats?.avgOrderPrice ?? null,
        orderConversionRate: conversionStats?.orderConversionRate ?? null,
        paidPV: paidTrafficStats?.paidPV ?? null,
        paidRatio: paidTrafficStats?.paidRatio ?? null,
        paidCost: paidTrafficStats?.cost ?? null,
        paidDirectGMV: paidTrafficStats?.directGMV ?? null,
        paidDirectROI: paidTrafficStats?.directROI ?? null,
        paidOverallROI: paidTrafficStats?.overallROI ?? null,
        rawData: null,
      })
    } catch (err) {
      // 忽略写入异常（可能是重复主键等）
    }
  }

  private emitSnapshot() {
    const trafficStats = this.getCollectedTraffic()
    const conversionStats = this.getCollectedConversion()
    const paidTrafficStats = this.getCollectedPaidTraffic()
    const hasData = !!trafficStats || !!conversionStats || !!paidTrafficStats || this.orderBuffer.length > 0
    if (!hasData) return

    MonitorManager.saveCompassSnapshot(this.monitorTargetId || '__global__', {
      tradeStats: this.getCollectedOrders(),
      trafficStats: trafficStats ?? undefined,
      conversionStats: conversionStats ?? undefined,
      paidTrafficStats: paidTrafficStats ?? undefined,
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
