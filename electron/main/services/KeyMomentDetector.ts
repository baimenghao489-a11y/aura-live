import { createLogger } from '#/logger'

const logger = createLogger('KeyMomentDetector')

export interface KeyMoment {
  type: 'order_peak' | 'viewer_peak' | 'viewer_drop' | 'comment_burst'
  startMs: number
  endMs: number
  reason: string
  metrics: Record<string, number | string>
}

export interface KeyMomentResult {
  moments: KeyMoment[]
  totalDurationMs: number
}

export class KeyMomentDetector {
  detectFromSnapshots(
    snapshots: LiveRoomData[],
    orders: LiveOrderMessage[],
    recordingStartTime: number,
  ): KeyMomentResult {
    const moments: KeyMoment[] = []
    const sortedSnaps = [...snapshots].sort((a, b) => a.timestamp - b.timestamp)
    const offsetMs = (ts: number) => Math.max(0, ts - recordingStartTime)

    if (sortedSnaps.length < 2) {
      return { moments, totalDurationMs: 0 }
    }

    const viewerPeaks = this.findViewerPeaks(sortedSnaps, recordingStartTime)
    moments.push(...viewerPeaks)

    const viewerDrops = this.findViewerDrops(sortedSnaps, recordingStartTime)
    moments.push(...viewerDrops)

    const commentBursts = this.findCommentBursts(sortedSnaps, recordingStartTime)
    moments.push(...commentBursts)

    const orderPeaks = this.findOrderPeaks(orders, recordingStartTime)
    moments.push(...orderPeaks)

    moments.sort((a, b) => a.startMs - b.startMs)

    const totalDurationMs = sortedSnaps.length > 0
      ? offsetMs(sortedSnaps[sortedSnaps.length - 1].timestamp)
      : 0

    logger.info(`关键时段检测完成: ${moments.length} 个`)
    return { moments, totalDurationMs }
  }

  private findViewerPeaks(snapshots: LiveRoomData[], recordingStartTime: number): KeyMoment[] {
    const peaks: KeyMoment[] = []
    const windowSize = 3

    for (let i = windowSize; i < snapshots.length; i++) {
      const window = snapshots.slice(i - windowSize, i + 1)
      const current = snapshots[i]
      const prevAvg = window.slice(0, -1).reduce((s, p) => s + (p.viewerCount || 0), 0) / windowSize

      const currentViewers = current.viewerCount || 0
      if (prevAvg > 50 && currentViewers > prevAvg * 1.5 && currentViewers > prevAvg + 20) {
        peaks.push({
          type: 'viewer_peak',
          startMs: Math.max(0, current.timestamp - recordingStartTime - 30000),
          endMs: Math.max(0, current.timestamp - recordingStartTime + 30000),
          reason: `在线人数从 ${Math.round(prevAvg)} 飙升到 ${currentViewers}`,
          metrics: {
            before: Math.round(prevAvg),
            after: currentViewers,
            changePercent: Math.round(((currentViewers - prevAvg) / prevAvg) * 100),
          },
        })
      }
    }

    return peaks.slice(0, 3)
  }

  private findViewerDrops(snapshots: LiveRoomData[], recordingStartTime: number): KeyMoment[] {
    const drops: KeyMoment[] = []

    for (let i = 1; i < snapshots.length; i++) {
      const prev = snapshots[i - 1]
      const curr = snapshots[i]
      const prevViewers = prev.viewerCount || 0
      const currViewers = curr.viewerCount || 0

      if (prevViewers > 30 && currViewers < prevViewers * 0.6 && prevViewers - currViewers > 15) {
        const dropPercent = Math.round(((prevViewers - currViewers) / prevViewers) * 100)
        drops.push({
          type: 'viewer_drop',
          startMs: Math.max(0, prev.timestamp - recordingStartTime),
          endMs: Math.max(0, curr.timestamp - recordingStartTime),
          reason: `在线人数骤降 ${dropPercent}%（${prevViewers} → ${currViewers}）`,
          metrics: {
            before: prevViewers,
            after: currViewers,
            dropPercent,
          },
        })
      }
    }

    return drops.slice(0, 3)
  }

  private findCommentBursts(snapshots: LiveRoomData[], recordingStartTime: number): KeyMoment[] {
    const bursts: KeyMoment[] = []

    for (let i = 1; i < snapshots.length; i++) {
      const prev = snapshots[i - 1]
      const curr = snapshots[i]
      const prevComments = prev.commentCount || 0
      const currComments = curr.commentCount || 0

      if (prevComments > 3 && currComments > prevComments * 2 && currComments > prevComments + 5) {
        bursts.push({
          type: 'comment_burst',
          startMs: Math.max(0, prev.timestamp - recordingStartTime),
          endMs: Math.max(0, curr.timestamp - recordingStartTime),
          reason: `弹幕互动暴增 ${currComments} 条（上一周期 ${prevComments} 条）`,
          metrics: {
            before: prevComments,
            after: currComments,
            increase: currComments - prevComments,
          },
        })
      }
    }

    return bursts.slice(0, 3)
  }

  private findOrderPeaks(orders: LiveOrderMessage[], recordingStartTime: number): KeyMoment[] {
    if (orders.length === 0) return []

    const windowMs = 5 * 60 * 1000
    const windows = new Map<string, { count: number; gmv: number; startMs: number }>()

    for (const order of orders) {
      const orderMs = order.order_ts * 1000
      const offset = orderMs - recordingStartTime
      if (offset < 0) continue
      const windowKey = Math.floor(offset / windowMs).toString()
      const existing = windows.get(windowKey) || { count: 0, gmv: 0, startMs: offset }
      existing.count++
      existing.gmv += order.price || 0
      windows.set(windowKey, existing)
    }

    const sorted = Array.from(windows.values())
      .filter(w => w.count >= 2)
      .sort((a, b) => b.count - a.count)

    return sorted.slice(0, 3).map(w => ({
      type: 'order_peak' as const,
      startMs: Math.max(0, w.startMs - 30000),
      endMs: w.startMs + windowMs,
      reason: `5分钟内成交 ${w.count} 单，GMV ¥${w.gmv.toFixed(2)}`,
      metrics: {
        orders: w.count,
        gmv: `¥${w.gmv.toFixed(2)}`,
        avgOrderPrice: w.count > 0 ? `¥${(w.gmv / w.count).toFixed(2)}` : '¥0',
      },
    }))
  }
}

export const keyMomentDetector = new KeyMomentDetector()
