import { createLogger } from '#/logger'

const logger = createLogger('BarrageAnalyzer')

// 正面情感关键词
const POSITIVE_KEYWORDS: Record<string, number> = {
  '哈哈': 2, '哈哈哈': 3, '666': 3, '牛逼': 3, '牛': 2, '厉害': 2,
  '卧槽': 3, '哇': 2, '太好看了': 2, '爱了': 2, '买': 2, '下单': 2,
  '想要': 1, '好看': 2, '帅': 2, '美': 2, '绝了': 3, '太棒了': 2,
  '给力': 2, '加油': 1, '支持': 1, '冲': 2, '冲冲冲': 3, '上头': 2,
  '笑死': 2, '太强了': 2, 'nb': 2, 'yyds': 3, '种草': 2, '必买': 2,
}

// 负面情感关键词
const NEGATIVE_KEYWORDS: Record<string, number> = {
  '假': 2, '贵': 1, '差': 2, '不好': 2, '退': 2, '骗子': 3,
  '垃圾': 3, '恶心': 3, '坑': 2, '黑心': 3, '太贵了': 2, '别买': 2,
}

export interface BarrageMessage {
  content: string
  nickName?: string
  timestamp: number
}

export interface BarrageHighlight {
  type: 'barrage_highlight'
  startMs: number
  endMs: number
  heatScore: number
  densityScore: number
  sentimentScore: number
  keywordScore: number
  topKeywords: { word: string; count: number }[]
  positiveRatio: number
  messageCount: number
  summary: string
}

export interface BarrageAnalysisResult {
  highlights: BarrageHighlight[]
  totalMessages: number
  averageDensity: number
}

const WINDOW_MS = 10_000 // 10秒滑动窗口
const MIN_HIGHLIGHT_DURATION_MS = 5000 // 最短高光持续5秒
const MERGE_GAP_MS = 15_000 // 相邻高光间隔<15s则合并
const HEAT_THRESHOLD = 60 // 热度分阈值

export class BarrageAnalyzer {
  analyze(
    messages: BarrageMessage[],
    recordingStartTime: number,
  ): BarrageAnalysisResult {
    if (messages.length < 5) {
      return { highlights: [], totalMessages: messages.length, averageDensity: 0 }
    }

    const sorted = [...messages].sort((a, b) => a.timestamp - b.timestamp)
    const totalDuration = sorted[sorted.length - 1].timestamp - sorted[0].timestamp
    if (totalDuration <= 0) {
      return { highlights: [], totalMessages: messages.length, averageDensity: 0 }
    }

    // 计算平均密度（条/分钟）
    const averageDensity = (messages.length / totalDuration) * 60_000

    // 滑动窗口分析
    const windows = this.computeWindows(sorted, recordingStartTime)

    // 筛选高热度窗口
    const hotWindows = windows.filter(w => w.heatScore >= HEAT_THRESHOLD)

    // 合并相邻窗口
    const merged = this.mergeWindows(hotWindows, recordingStartTime)

    logger.info(`弹幕分析完成: ${messages.length} 条消息, ${merged.length} 个高光区间`)
    return {
      highlights: merged,
      totalMessages: messages.length,
      averageDensity: Math.round(averageDensity * 10) / 10,
    }
  }

  private computeWindows(messages: BarrageMessage[], recordingStartTime: number) {
    const windows: {
      startMs: number
      endMs: number
      messages: BarrageMessage[]
      densityScore: number
      sentimentScore: number
      keywordScore: number
      heatScore: number
    }[] = []

    let windowStart = messages[0].timestamp
    let windowMessages: BarrageMessage[] = []

    for (const msg of messages) {
      if (msg.timestamp - windowStart > WINDOW_MS) {
        if (windowMessages.length > 0) {
          const scores = this.scoreWindow(windowMessages)
          windows.push({
            startMs: Math.max(0, windowStart - recordingStartTime),
            endMs: Math.max(0, windowMessages[windowMessages.length - 1].timestamp - recordingStartTime),
            messages: windowMessages,
            ...scores,
          })
        }
        // 滑动窗口：前进5秒
        windowStart += 5000
        windowMessages = windowMessages.filter(m => m.timestamp >= windowStart)
      }
      windowMessages.push(msg)
    }

    // 最后一个窗口
    if (windowMessages.length > 0) {
      const scores = this.scoreWindow(windowMessages)
      windows.push({
        startMs: Math.max(0, windowStart - recordingStartTime),
        endMs: Math.max(0, windowMessages[windowMessages.length - 1].timestamp - recordingStartTime),
        messages: windowMessages,
        ...scores,
      })
    }

    return windows
  }

  private scoreWindow(messages: BarrageMessage[]) {
    const count = messages.length

    // 密度分（0-100）：消息数越多分越高
    const densityScore = Math.min(100, count * 3)

    // 情感分（0-100）
    let positiveWeight = 0
    let negativeWeight = 0
    let totalSentiment = 0
    let sentimentCount = 0

    const keywordFreq = new Map<string, number>()

    for (const msg of messages) {
      const text = msg.content.toLowerCase()
      let msgPositive = 0
      let msgNegative = 0

      for (const [keyword, weight] of Object.entries(POSITIVE_KEYWORDS)) {
        if (text.includes(keyword)) {
          msgPositive += weight
          keywordFreq.set(keyword, (keywordFreq.get(keyword) || 0) + 1)
        }
      }
      for (const [keyword, weight] of Object.entries(NEGATIVE_KEYWORDS)) {
        if (text.includes(keyword)) {
          msgNegative += weight
          keywordFreq.set(keyword, (keywordFreq.get(keyword) || 0) + 1)
        }
      }

      positiveWeight += msgPositive
      negativeWeight += msgNegative
      if (msgPositive > 0 || msgNegative > 0) {
        totalSentiment += (msgPositive - msgNegative)
        sentimentCount++
      }
    }

    // 情感分：正面情绪占比越高分越高
    const totalEmotion = positiveWeight + negativeWeight
    const positiveRatio = totalEmotion > 0 ? positiveWeight / totalEmotion : 0.5
    const sentimentScore = Math.round(positiveRatio * 100)

    // 关键词分（0-100）：命中关键词的消息越多分越高
    const keywordHits = [...keywordFreq.values()].reduce((s, c) => s + c, 0)
    const keywordScore = Math.min(100, keywordHits * 5)

    // 综合热度分
    const heatScore = Math.round(
      densityScore * 0.4 + sentimentScore * 0.3 + keywordScore * 0.3,
    )

    return { densityScore, sentimentScore, keywordScore, heatScore, keywordFreq, positiveRatio }
  }

  private mergeWindows(
    windows: ReturnType<typeof this.computeWindows>,
    recordingStartTime: number,
  ): BarrageHighlight[] {
    if (windows.length === 0) return []

    const sorted = [...windows].sort((a, b) => a.startMs - b.startMs)
    const merged: BarrageHighlight[] = []

    let current = { ...sorted[0] }

    for (let i = 1; i < sorted.length; i++) {
      const next = sorted[i]
      if (next.startMs - current.endMs <= MERGE_GAP_MS) {
        // 合并
        current.endMs = Math.max(current.endMs, next.endMs)
        current.heatScore = Math.max(current.heatScore, next.heatScore)
        current.densityScore = Math.max(current.densityScore, next.densityScore)
        current.sentimentScore = Math.max(current.sentimentScore, next.sentimentScore)
        current.keywordScore = Math.max(current.keywordScore, next.keywordScore)
        current.messages = [...current.messages, ...next.messages]
      } else {
        merged.push(this.windowToHighlight(current))
        current = { ...next }
      }
    }
    merged.push(this.windowToHighlight(current))

    // 过滤太短的高光
    return merged.filter(h => (h.endMs - h.startMs) >= MIN_HIGHLIGHT_DURATION_MS)
  }

  private windowToHighlight(window: {
    startMs: number
    endMs: number
    messages: BarrageMessage[]
    densityScore: number
    sentimentScore: number
    keywordScore: number
    heatScore: number
    keywordFreq?: Map<string, number>
    positiveRatio?: number
  }): BarrageHighlight {
    const keywordFreq = window.keywordFreq || new Map<string, number>()
    const positiveRatio = window.positiveRatio ?? 0.5

    // 取 Top5 关键词
    const topKeywords = [...keywordFreq.entries()]
      .sort((a, b) => b[1] - a[1])
      .slice(0, 5)
      .map(([word, count]) => ({ word, count }))

    const durationSec = Math.round((window.endMs - window.startMs) / 1000)
    const keywordStr = topKeywords.slice(0, 3).map(k => k.word).join('、')

    let summary = ''
    if (window.heatScore >= 90) {
      summary = `${durationSec}秒内弹幕爆发 ${window.messages.length} 条，关键词：${keywordStr || '无'}，正面情绪占比 ${Math.round(positiveRatio * 100)}%`
    } else if (window.heatScore >= 75) {
      summary = `${durationSec}秒内弹幕活跃 ${window.messages.length} 条，关键词：${keywordStr || '无'}`
    } else {
      summary = `${durationSec}秒内弹幕互动 ${window.messages.length} 条`
    }

    return {
      type: 'barrage_highlight',
      startMs: window.startMs,
      endMs: window.endMs,
      heatScore: window.heatScore,
      densityScore: window.densityScore,
      sentimentScore: window.sentimentScore,
      keywordScore: window.keywordScore,
      topKeywords,
      positiveRatio: Math.round(positiveRatio * 100) / 100,
      messageCount: window.messages.length,
      summary,
    }
  }
}

export const barrageAnalyzer = new BarrageAnalyzer()
