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
    const durationMin = history.duration ? Math.round(history.duration / 60) : 0
    const startStr = new Date(history.startTime).toLocaleString('zh-CN')
    const endStr = history.endTime ? new Date(history.endTime).toLocaleString('zh-CN') : '未知'

    let prompt = `你是一个专业的直播运营分析师。请根据以下直播数据，生成一份结构化的直播回顾总结。

## 直播基本信息
- 主播：${history.hostName}
- 平台：${history.platform}
- 开播时间：${startStr}
- 下播时间：${endStr}
- 直播时长：${durationMin} 分钟

## 实时互动数据
- 最高在线人数：${hd.peakViewers.value}
- 平均在线人数：${hd.avgViewers}
- 弹幕峰值：${hd.peakComments.value}
- 数据快照数：${hd.snapshotCount}

## 自动识别的高光时刻
${hd.highlights.map((h, i) => `${i + 1}. ${h.title}（${new Date(h.timestamp).toLocaleTimeString('zh-CN')}）：${h.description}`).join('\n')}
`

    if (history.tradeStats) {
      const ts = history.tradeStats
      prompt += `
## 交易数据
- 总订单数：${ts.totalOrders}
- 已付款订单：${ts.paidOrders}
- 总GMV：¥${ts.totalGMV.toFixed(2)}
- 已付款GMV：¥${ts.paidGMV.toFixed(2)}
- 付款率：${ts.totalOrders > 0 ? ((ts.paidOrders / ts.totalOrders) * 100).toFixed(1) : 0}%
`

      if (ts.productStats && ts.productStats.length > 0) {
        prompt += `
### 商品销售排行
`
        const sorted = [...ts.productStats].sort((a, b) => b.paidAmount - a.paidAmount)
        for (const p of sorted.slice(0, 5)) {
          prompt += `- ${p.productTitle}：¥${p.paidAmount.toFixed(2)}（${p.paidQuantity}单）\n`
        }
      }
    }

    if (history.trafficStats) {
      const ts = history.trafficStats
      prompt += `
## 流量来源分析
- 总观看量：${ts.totalPV}
- 推荐FEED：${ts.feedPV}（${ts.feedRatio}%）
- 直播广场：${ts.squarePV}（${ts.squareRatio}%）
- 搜索：${ts.searchPV}（${ts.searchRatio}%）
- 短视频：${ts.videoPV}（${ts.videoRatio}%）
- 其他：${ts.otherPV}（${ts.otherRatio}%）
`
    }

    if (history.conversionStats) {
      const cs = history.conversionStats
      prompt += `
## 转化数据
- UV价值：${cs.uvValue}
- 粉丝成交占比：${(cs.fanGMVRatio * 100).toFixed(1)}%
- 粉丝购买人数：${cs.fanBuyerCount}
- 平均客单价：¥${cs.avgOrderPrice.toFixed(2)}
- 订单转化率：${(cs.orderConversionRate * 100).toFixed(2)}%
`
    }

    prompt += `
---

请按以下结构输出总结报告（使用 Markdown 格式）：

### 一、本场概览
用2-3句话概括本场直播的整体表现，突出最核心的亮点或问题。

### 二、数据亮点
- 📊 流量方面：哪些渠道表现突出，流量高峰出现在什么时段
- 💰 转化方面：GMV/UV价值表现，客单价水平
- 🎯 商品方面：哪些商品表现优异，转化率如何

### 三、高光时刻
结合在线人数变化，列出本场直播的关键节点：
1. 时间点 → 事件描述 → 数据表现
2. 时间点 → 事件描述 → 数据表现
3. ...

### 四、待改进点
分析数据中暴露的短板：
- 流量低谷期：什么时段？可能原因？
- 转化薄弱：哪个环节转化率偏低？
- 商品表现：是否有商品讲解后转化不理想？

### 五、优化建议
基于数据给出具体的、可执行的改进建议（话术优化、商品讲解节奏、流量运营等）。

### 六、核心指标
| 指标 | 数值 | 说明 |
|------|------|------|
| GMV | ¥${history.tradeStats ? history.tradeStats.paidGMV.toFixed(2) : 'N/A'} | |
| UV价值 | ${history.conversionStats ? history.conversionStats.uvValue : 'N/A'} | |
| 订单数 | ${history.tradeStats ? history.tradeStats.paidOrders : 'N/A'} | |
| 最高在线 | ${hd.peakViewers.value} | |
| 平均在线 | ${hd.avgViewers} | |
| 直播时长 | ${durationMin}分钟 | |

注意：以上指标表格中请使用实际数据填充，不要留空或写"N/A"。如果某项数据不可用，请在说明栏注明原因。`

    return prompt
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
    const overview = this.extractBetween(raw, '一、本场概览', '二、数据亮点')
    const highlights = this.extractBetween(raw, '二、数据亮点', '三、高光时刻')
    const highlightMoments = this.extractBetween(raw, '三、高光时刻', '四、待改进点')
    const improvements = this.extractBetween(raw, '四、待改进点', '五、优化建议')
    const suggestions = this.extractBetween(raw, '五、优化建议', '六、核心指标')
    const metricsTable = this.extractBetween(raw, '六、核心指标', null)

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
