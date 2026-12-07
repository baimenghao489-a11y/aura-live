import { createLogger } from '#/logger'
import { barrageAnalyzer, type BarrageMessage } from '#/services/BarrageAnalyzer'

const logger = createLogger('Highlighter')

export interface HighlightMoment {
  type: 'peak_viewers' | 'comment_burst' | 'order_peak' | 'gift_peak' | 'traffic_spike' | 'barrage_highlight'
  title: string
  timestamp: number
  duration: number
  metrics: { label: string; value: string | number; change?: string }[]
  description: string
  recordingOffset?: number
  // 弹幕高光扩展字段
  heatScore?: number
  topKeywords?: { word: string; count: number }[]
  positiveRatio?: number
}

export interface HighlightOptions {
  recordingStartTime?: number
  barrageMessages?: BarrageMessage[]
}

export function findHighlights(
  snapshots: LiveRoomData[],
  orders: LiveOrderMessage[],
  options: HighlightOptions = {},
): HighlightMoment[] {
  if (snapshots.length === 0) return []

  const sortedSnaps = [...snapshots].sort((a, b) => a.timestamp - b.timestamp)
  const highlights: HighlightMoment[] = []

  const peakViewers = findPeakViewers(sortedSnaps)
  if (peakViewers) highlights.push(peakViewers)

  const commentBursts = findCommentBursts(sortedSnaps)
  highlights.push(...commentBursts)

  const orderPeaks = findOrderPeaks(orders, sortedSnaps[0].timestamp)
  if (orderPeaks.length > 0) highlights.push(...orderPeaks.slice(0, 2))

  const giftPeaks = findGiftPeaks(sortedSnaps)
  highlights.push(...giftPeaks)

  // 弹幕文本高光分析
  if (options.barrageMessages && options.barrageMessages.length > 0 && options.recordingStartTime) {
    const barrageResult = barrageAnalyzer.analyze(options.barrageMessages, options.recordingStartTime)
    for (const bh of barrageResult.highlights) {
      const keywordStr = bh.topKeywords.slice(0, 3).map(k => `${k.word}(${k.count})`).join(' ')
      highlights.push({
        type: 'barrage_highlight',
        title: `弹幕爆发 - ${formatTime(options.recordingStartTime + bh.startMs)}`,
        timestamp: options.recordingStartTime + bh.startMs,
        duration: Math.round((bh.endMs - bh.startMs) / 1000),
        metrics: [
          { label: '弹幕数', value: bh.messageCount },
          { label: '热度', value: bh.heatScore },
          { label: '正面情绪', value: `${Math.round((bh.positiveRatio || 0) * 100)}%` },
        ],
        description: bh.summary,
        recordingOffset: bh.startMs,
        heatScore: bh.heatScore,
        topKeywords: bh.topKeywords,
        positiveRatio: bh.positiveRatio,
      })
    }
  }

  if (options.recordingStartTime) {
    for (const h of highlights) {
      h.recordingOffset = Math.max(0, h.timestamp - options.recordingStartTime)
    }
  }

  highlights.sort((a, b) => b.timestamp - a.timestamp)

  logger.info(`识别到 ${highlights.length} 个高光时刻`)
  return highlights
}

function formatTime(ts: number): string {
  return new Date(ts).toLocaleTimeString('zh-CN', { hour: '2-digit', minute: '2-digit' })
}

function findPeakViewers(snapshots: LiveRoomData[]): HighlightMoment | null {
  let peak: LiveRoomData | null = null
  for (const s of snapshots) {
    if (!peak || (s.viewerCount || 0) > (peak.viewerCount || 0)) {
      peak = s
    }
  }
  if (!peak || !peak.viewerCount) return null

  const avgViewers = Math.round(
    snapshots.reduce((sum, s) => sum + (s.viewerCount || 0), 0) / snapshots.length,
  )

  return {
    type: 'peak_viewers',
    title: `人气高峰 - ${formatTime(peak.timestamp)}`,
    timestamp: peak.timestamp,
    duration: 60,
    metrics: [
      { label: '最高在线', value: peak.viewerCount },
      { label: '平均在线', value: avgViewers, change: `+${peak.viewerCount - avgViewers}` },
    ],
    description: `${formatTime(peak.timestamp)} 在线人数达到 ${peak.viewerCount}，为本场直播最高`,
  }
}

function findCommentBursts(snapshots: LiveRoomData[]): HighlightMoment[] {
  const results: HighlightMoment[] = []

  for (let i = 1; i < snapshots.length; i++) {
    const prev = snapshots[i - 1]
    const curr = snapshots[i]
    const prevCount = prev.commentCount || 0
    const currCount = curr.commentCount || 0

    if (prevCount > 5 && currCount > prevCount * 2) {
      const change = `${((currCount / prevCount - 1) * 100).toFixed(0)}%`
      results.push({
        type: 'comment_burst',
        title: `互动爆发 - ${formatTime(curr.timestamp)}`,
        timestamp: curr.timestamp,
        duration: 60,
        metrics: [
          { label: '弹幕数', value: currCount },
          { label: '较前一周期', value: `↑${change}` },
        ],
        description: `${formatTime(curr.timestamp)} 弹幕互动暴增 ${change}，达到 ${currCount} 条`,
      })
    }
  }

  return results.slice(0, 2)
}

function findOrderPeaks(orders: LiveOrderMessage[], sessionStart: number): HighlightMoment[] {
  if (orders.length === 0) return []

  const ordersByWindow = new Map<string, { count: number; gmv: number; ts: number }>()
  const windowMs = 5 * 60 * 1000

  for (const order of orders) {
    const windowKey = Math.floor((order.order_ts - sessionStart) / windowMs).toString()
    const existing = ordersByWindow.get(windowKey) || { count: 0, gmv: 0, ts: order.order_ts }
    existing.count++
    existing.gmv += order.price || 0
    ordersByWindow.set(windowKey, existing)
  }

  const sorted = Array.from(ordersByWindow.values())
    .filter(w => w.count >= 2)
    .sort((a, b) => b.count - a.count)

  return sorted.slice(0, 2).map(w => ({
    type: 'order_peak' as const,
    title: `转化高峰 - ${formatTime(w.ts)}`,
    timestamp: w.ts,
    duration: 300,
    metrics: [
      { label: '订单数', value: w.count },
      { label: '预估GMV', value: `¥${w.gmv.toFixed(2)}` },
    ],
    description: `${formatTime(w.ts)} 前后 5 分钟内产生 ${w.count} 笔订单，预估 GMV ¥${w.gmv.toFixed(2)}`,
  }))
}

function findGiftPeaks(snapshots: LiveRoomData[]): HighlightMoment[] {
  const withGifts = snapshots
    .filter(s => (s.giftAmount || 0) > 0)
    .sort((a, b) => (b.giftAmount || 0) - (a.giftAmount || 0))

  return withGifts.slice(0, 2).map(s => ({
    type: 'gift_peak' as const,
    title: `礼物高峰 - ${formatTime(s.timestamp)}`,
    timestamp: s.timestamp,
    duration: 60,
    metrics: [
      { label: '礼物金额', value: `¥${(s.giftAmount || 0).toFixed(2)}` },
    ],
    description: `${formatTime(s.timestamp)} 收到价值 ¥${(s.giftAmount || 0).toFixed(2)} 的礼物`,
  }))
}
