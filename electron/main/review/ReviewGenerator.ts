import { AIChatService } from '#/services/AIChatServices'
import { createLogger } from '#/logger'
import { monitorHistoryDao, liveReviewDao } from '#/database'
import { monitorManager } from '#/monitor/MonitorManager'
import { findHighlights } from './Highlighter'
import type { LiveReviewData } from '#/database/dao/liveReviewDao'

const logger = createLogger('ReviewGenerator')

export interface ReviewAIConfig {
  apiKey: string
  provider: string
  model: string
  customBaseURL?: string
}

export interface ReviewGenerateResult {
  success: boolean
  review?: LiveReviewData
  error?: string
}

export class ReviewGenerator {
  private aiService: AIChatService

  constructor(private config: ReviewAIConfig) {
    this.aiService = AIChatService.createService(
      config.apiKey,
      config.provider,
      config.customBaseURL,
    )
  }

  async generate(historyId: string): Promise<ReviewGenerateResult> {
    try {
      const history = monitorHistoryDao.getHistoryById(historyId)
      if (!history) {
        return { success: false, error: `直播记录不存在: ${historyId}` }
      }

      if (!history.endTime || !history.duration) {
        return { success: false, error: '直播尚未结束，无法生成回顾' }
      }

      const snapshots = monitorManager.getSnapshotsForTarget(history.targetId)
      const highlighterData = this.extractHighlightData(snapshots, history)

      const prompt = this.buildPrompt(history, highlighterData)
      logger.info(`开始生成回顾: ${history.hostName} (${historyId})`)

      const rawResponse = await this.aiService.chat(
        [{ role: 'user', content: prompt }],
        this.config.model,
      )

      const reviewData = this.parseResponse(rawResponse, history, highlighterData.highlights)
      const review = liveReviewDao.insertLiveReview(reviewData)

      logger.info(`回顾生成完成: ${history.hostName}`)
      return { success: true, review }
    } catch (error) {
      const msg = error instanceof Error ? error.message : String(error)
      logger.error('回顾生成失败', error)
      return { success: false, error: msg }
    }
  }

  private extractHighlightData(
    snapshots: LiveRoomData[],
    history: MonitorHistoryRecord,
  ) {
    const sortedSnaps = [...snapshots].sort((a, b) => a.timestamp - b.timestamp)

    const peakViewers = sortedSnaps.reduce(
      (max, s) => (s.viewerCount && s.viewerCount > max.value ? { value: s.viewerCount, time: s.timestamp } : max),
      { value: 0, time: 0 },
    )
    const peakComments = sortedSnaps.reduce(
      (max, s) => (s.commentCount && s.commentCount > max.value ? { value: s.commentCount, time: s.timestamp } : max),
      { value: 0, time: 0 },
    )

    let avgViewers = 0
    if (sortedSnaps.length > 0) {
      avgViewers = Math.round(
        sortedSnaps.reduce((sum, s) => sum + (s.viewerCount || 0), 0) / sortedSnaps.length,
      )
    }

    const orders = history.tradeStats?.orders || []
    const highlights = findHighlights(snapshots, orders)

    return {
      peakViewers,
      peakComments,
      avgViewers,
      snapshotCount: sortedSnaps.length,
      highlights,
      viewerTimeline: sortedSnaps.slice(-20).map(s => ({
        time: s.timestamp,
        viewers: s.viewerCount || 0,
        comments: s.commentCount || 0,
      })),
    }
  }

  private buildPrompt(
    history: MonitorHistoryRecord,
    hd: ReturnType<typeof this.extractHighlightData>,
  ): string {
    const durationSeconds = history.duration ? Math.floor(history.duration / 1000) : 0
    const durationMin = Math.round(durationSeconds / 60)
    const startStr = new Date(history.startTime).toLocaleString('zh-CN')
    const endStr = history.endTime ? new Date(history.endTime).toLocaleString('zh-CN') : '未知'

    const promptParts: string[] = []

    promptParts.push(`你是一个专业的抖音直播运营分析师。请根据以下直播数据，从运营角度进行深度复盘分析。你的分析要像资深运营一样，能从数据中看出问题根源，给出可落地的改进建议。

## 直播基本信息
- 主播：${history.hostName}
- 开播时间：${startStr}
- 下播时间：${endStr}
- 直播时长：${durationMin} 分钟
- 平台：${history.platform}

## 流量与留存数据
- 最高在线人数（PCU）：${hd.peakViewers.value}
- 平均在线人数（ACU）：${hd.avgViewers}
- 弹幕互动峰值：${hd.peakComments.value}

${hd.viewerTimeline.length > 0 ? `## 在线人数时间序列（最近 ${hd.viewerTimeline.length} 个快照）
| 时间 | 在线人数 | 弹幕数 |
|------|---------|-------|
${hd.viewerTimeline.map(t => `| ${new Date(t.time).toLocaleTimeString('zh-CN')} | ${t.viewers} | ${t.comments} |`).join('\n')}
` : ''}`)

    if (history.tradeStats) {
      const ts = history.tradeStats
      const paidRate = ts.totalOrders > 0 ? ((ts.paidOrders / ts.totalOrders) * 100).toFixed(1) : '0'
      promptParts.push(`
## 交易数据
- 总订单数：${ts.totalOrders} | 已付款订单：${ts.paidOrders}
- 总GMV：¥${ts.totalGMV.toFixed(2)} | 已付款GMV：¥${ts.paidGMV.toFixed(2)}
- 付款率：${paidRate}%
- 未支付订单数：${ts.totalOrders - ts.paidOrders}（流失订单，需分析原因）`)

      if (ts.productStats && ts.productStats.length > 0) {
        const sorted = [...ts.productStats].sort((a, b) => b.paidAmount - a.paidAmount)
        const topProduct = sorted[0]
        promptParts.push(`
### 商品销售排行（共 ${ts.productStats.length} 个商品）
| 排名 | 商品名称 | 售价 | 下单量 | 付款量 | 付款金额 | 付款率 |
|------|---------|------|-------|-------|---------|-------|
${sorted.slice(0, 10).map((p, i) => `| ${i + 1} | ${p.productTitle} | ¥${p.price.toFixed(2)} | ${p.quantity} | ${p.paidQuantity} | ¥${p.paidAmount.toFixed(2)} | ${p.quantity > 0 ? ((p.paidQuantity / p.quantity) * 100).toFixed(1) : 0}% |`).join('\n')}

爆款商品：**${topProduct.productTitle}** 贡献 ¥${topProduct.paidAmount.toFixed(2)}，占已付款GMV的 ${ts.paidGMV > 0 ? ((topProduct.paidAmount / ts.paidGMV) * 100).toFixed(1) : 0}%
${sorted.length > 1 ? `末尾商品：${sorted[sorted.length - 1].productTitle} 仅付款 ${sorted[sorted.length - 1].paidQuantity} 单` : ''}`)
      }
    }

    if (history.trafficStats) {
      const ts = history.trafficStats
      promptParts.push(`
## 流量来源分析
- 总观看量（PV）：${ts.totalPV}
- 推荐FEED：${ts.feedRatio}%（${ts.feedPV}）
- 直播广场：${ts.squareRatio}%（${ts.squarePV}）
- 搜索流量：${ts.searchRatio}%（${ts.searchPV}）
- 短视频引流：${ts.videoRatio}%（${ts.videoPV}）
- 其他渠道：${ts.otherRatio}%（${ts.otherPV}）

流量结构判断：
${ts.feedRatio > 50 ? '- ⚠️ 严重依赖推荐流量，自然流量占比过高，付费投流可能不足' : '- 流量结构相对健康'}
${ts.videoRatio > 10 ? '- 📹 短视频引流效果明显，可加大短视频内容投入' : '- 短视频引流偏弱，建议加强直播预告和切片发布'}
${ts.searchRatio > 10 ? '- 🔍 搜索流量占比较高，商品标题和SEO优化做得好' : ''}`)

      if (history.paidTrafficStats) {
        const pts = history.paidTrafficStats
        promptParts.push(`
### 付费投流数据
- 付费流量占比：${pts.paidRatio}%
- 投放消耗：¥${pts.cost.toFixed(2)}
- 直接GMV：¥${pts.directGMV.toFixed(2)}
- 直接ROI：${pts.directROI.toFixed(2)}
- 整体ROI：${pts.overallROI.toFixed(2)}
${pts.overallROI < 1 ? '- ❌ ROI小于1，投放亏损，需要优化投放策略或主播承接能力' : pts.overallROI < 2 ? '- ⚠️ ROI在1-2之间，勉强盈利，有优化空间' : '- ✅ ROI健康，投放效果好'}`)
      }
    }

    if (history.conversionStats) {
      const cs = history.conversionStats
      promptParts.push(`
## 转化效率分析
- UV价值（千次观看成交额）：${cs.uvValue}
- 粉丝成交占比：${(cs.fanGMVRatio * 100).toFixed(1)}%
- 粉丝购买人数：${cs.fanBuyerCount}
- 平均客单价：¥${cs.avgOrderPrice.toFixed(2)}
- 订单转化率：${(cs.orderConversionRate * 100).toFixed(2)}%

${cs.uvValue < 500 ? '- ⚠️ UV价值偏低，单位流量变现效率不足，需优化话术和选品' : '- UV价值表现良好'}
${cs.fanGMVRatio < 0.3 ? '- 粉丝成交占比低，说明新客转化好或老粉复购弱' : '- 粉丝贡献稳定，私域沉淀效果不错'}
${cs.orderConversionRate < 0.02 ? '- ⚠️ 转化率偏低，可能存在价格阻力或逼单话术不足' : '- 转化率在合理水平'}`)
    }

    promptParts.push(`

## 自动识别的高光时刻
${hd.highlights.map((h, i) => `${i + 1}. ${h.title}：${h.description}${h.metrics.map(m => `（${m.label}: ${m.value}${m.change ? `, ${m.change}` : ''}）`).join('')}`).join('\n')}
`)

    promptParts.push(`---

请按以下结构输出复盘报告（使用 Markdown 格式）：

### 一、本场概览
用2-3句话概括本场直播的核心表现。指出本场最大的亮点是什么，最突出的问题是什么。要像给老板汇报一样，一针见血。

### 二、流量分析
- **流量规模**：场观、最高在线、平均在线的水平判断（好/中/差）
- **流量结构**：各渠道占比分析，哪个渠道贡献最大，哪个渠道低于预期
- **流量质量**：结合转化数据判断流量的精准度（流量高但转化低 → 流量不精准）
${history.paidTrafficStats ? '- **投放ROI**：付费流量的投产比分析，是否值得继续投放' : ''}
- **时间维度**：结合在线人数时间序列，指出流量高峰和低谷出现在什么时段

### 三、商品与转化分析
- **爆款分析**：哪些商品卖得好，为什么好（价格优势/需求强烈/讲解到位）
- **滞销品分析**：哪些商品卖得差，可能原因（价格高/话术弱/排品时机不对）
- **转化漏斗**：从下单到付款的转化率，未支付订单的原因推测
- **客单价**：当前客单价水平是否合理，有无提升空间

### 四、关键发现（这是最有价值的部分）
基于以上数据的交叉分析，提炼出3-5条关键发现。每条发现都要有数据支撑，格式为：
1. **发现**：XXX
   **数据依据**：XXX（引用具体数字）
   **可能原因**：XXX
   **影响程度**：高/中/低

### 五、待改进点
列出3-5个具体问题，按优先级排序：
1. [高/中/低] 问题描述
   - 数据表现：引用具体指标
   - 改进方向：给思路

### 六、优化建议
给出具体、可执行的下场直播优化方案：
- **话术层面**：针对什么问题，建议怎么说
- **排品层面**：商品顺序、讲解时长、价格策略怎么调整
- **流量运营**：投流策略、短视频预热、粉丝触达怎么做
- **节奏把控**：整场直播的节奏怎么优化（开场/过品/逼单/收尾）

### 七、核心指标看板
| 指标 | 数值 | 评级 | 说明 |
|------|------|------|------|
| GMV | ¥${history.tradeStats ? history.tradeStats.paidGMV.toFixed(2) : '-'} | - | |
| UV价值 | ${history.conversionStats ? history.conversionStats.uvValue : '-'} | ${history.conversionStats && history.conversionStats.uvValue < 500 ? '⚠️偏低' : '✅正常'} | |
| 付款订单数 | ${history.tradeStats ? history.tradeStats.paidOrders : '-'} | - | |
| 付款率 | ${history.tradeStats && history.tradeStats.totalOrders > 0 ? ((history.tradeStats.paidOrders / history.tradeStats.totalOrders) * 100).toFixed(1) + '%' : '-'} | ${history.tradeStats && history.tradeStats.totalOrders > 0 && (history.tradeStats.paidOrders / history.tradeStats.totalOrders) < 0.7 ? '⚠️偏低' : '✅正常'} | |
| 最高在线 | ${hd.peakViewers.value} | - | |
| 平均在线 | ${hd.avgViewers} | - | |
| 客单价 | ¥${history.conversionStats ? history.conversionStats.avgOrderPrice.toFixed(2) : '-'} | - | |
| 直播时长 | ${durationMin}分钟 | - | |
${history.trafficStats ? `| 推荐FEED占比 | ${history.trafficStats.feedRatio}% | ${history.trafficStats.feedRatio > 50 ? '⚠️偏高' : '✅合理'} | |` : ''}
${history.paidTrafficStats ? `| 投放ROI | ${history.paidTrafficStats.overallROI.toFixed(2)} | ${history.paidTrafficStats.overallROI < 1 ? '❌亏损' : history.paidTrafficStats.overallROI < 2 ? '⚠️偏低' : '✅健康'} | |` : ''}

**分析要求：**
1. 不要只描述数据（如"GMV是XX元"），要解释数据背后的业务含义（如"GMV是XX元，主要靠爆款A拉动，但B商品转化率低拖了后腿"）
2. 每条分析和建议都要有具体数据支撑
3. 优化建议必须是下场直播能直接用的，不要空话套话
4. 如果某项数据不可用，跳过即可，不要编造数据`)

    return promptParts.join('\n')
  }

  private parseResponse(raw: string, history: MonitorHistoryRecord, autoHighlights: ReturnType<typeof findHighlights>): Omit<LiveReviewData, 'createdAt' | 'updatedAt'> {
    const sections = this.extractSections(raw)

    return {
      id: `review_${history.id}`,
      historyId: history.id,
      targetId: history.targetId,
      accountId: null,
      summaryJson: raw,
      overview: sections.overview || '',
      highlights: sections.highlights || '',
      highlightMoments: JSON.stringify(autoHighlights) || '[]',
      improvements: sections.improvements || '',
      suggestions: sections.suggestions || '',
      metricsTable: sections.metricsTable || '',
      notes: null,
      tags: null,
      notifyChannels: null,
      promptTokens: null,
      completionTokens: null,
      totalTokens: null,
      modelUsed: this.config.model,
    }
  }

  private extractSections(raw: string) {
    const overview = this.extractBetween(raw, '一、本场概览', '二、流量分析')
    const highlights = this.extractBetween(raw, '二、流量分析', '三、商品与转化分析')
    const highlightMoments = this.extractBetween(raw, '三、商品与转化分析', '四、关键发现')
    const improvements = this.extractBetween(raw, '四、关键发现', '五、待改进点')
    const suggestions = this.extractBetween(raw, '五、待改进点', '六、优化建议')
    const metricsTable = this.extractBetween(raw, '六、优化建议', '七、核心指标看板')

    return { overview, highlights, highlightMoments, improvements, suggestions, metricsTable }
  }

  private extractBetween(text: string, startMarker: string, endMarker: string | null): string {
    const startIdx = text.indexOf(startMarker)
    if (startIdx === -1) return ''

    let content = text.slice(startIdx + startMarker.length)

    if (endMarker) {
      const endIdx = content.indexOf(endMarker)
      if (endIdx !== -1) {
        content = content.slice(0, endIdx)
      }
    }

    return content.trim()
  }
}
