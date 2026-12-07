import { eq, desc, sql } from 'drizzle-orm'
import { getDb } from '../init'
import { monitorHistory, tradeStats, trafficStats, conversionStats, paidTrafficStats } from '../schema'
import type { MonitorHistoryRow } from './types'

export function getAllHistory(): MonitorHistoryRecord[] {
  const db = getDb()
  const rows = db.select().from(monitorHistory).orderBy(desc(monitorHistory.startTime)).all() as MonitorHistoryRow[]
  return rows.map(rowToRecord)
}

export function getHistoryByTarget(targetId: string): MonitorHistoryRecord[] {
  const db = getDb()
  const rows = db.select().from(monitorHistory).where(eq(monitorHistory.targetId, targetId)).orderBy(desc(monitorHistory.startTime)).all() as MonitorHistoryRow[]
  return rows.map(rowToRecord)
}

export function getHistoryById(id: string): MonitorHistoryRecord | null {
  const db = getDb()
  const row = db.select().from(monitorHistory).where(eq(monitorHistory.id, id)).get() as MonitorHistoryRow | undefined
  return row ? rowToRecord(row) : null
}

export function insertHistory(record: MonitorHistoryRecord): MonitorHistoryRecord {
  const db = getDb()
  const now = Date.now()
  db.insert(monitorHistory).values({
    id: record.id,
    targetId: record.targetId,
    platform: record.platform,
    hostName: record.hostName,
    startTime: record.startTime,
    endTime: record.endTime ?? null,
    durationSeconds: record.duration ?? null,
    status: record.endTime ? 'ended' : 'living',
    recordingFile: record.recordingFile ?? null,
    hasTradeData: record.tradeStats ? 1 : 0,
    hasTrafficData: record.trafficStats ? 1 : 0,
    createdAt: now,
  }).run()

  if (record.tradeStats) {
    insertTradeStats(record.id, record.tradeStats)
  }
  if (record.trafficStats) {
    insertTrafficStats(record.id, record.trafficStats)
  }
  if (record.conversionStats) {
    insertConversionStats(record.id, record.conversionStats)
  }
  if (record.paidTrafficStats) {
    insertPaidTrafficStats(record.id, record.paidTrafficStats)
  }

  return record
}

export function updateHistoryLiveStats(historyId: string, stats: {
  tradeStats?: LiveTradeStats
  trafficStats?: LiveTrafficStats
  conversionStats?: LiveConversionStats
  paidTrafficStats?: LivePaidTrafficStats
}): boolean {
  const db = getDb()
  const record = getHistoryById(historyId)
  if (!record) return false

  const updates: Record<string, unknown> = {}

  if (stats.tradeStats) {
    updates.hasTradeData = 1
    insertOrUpdateTradeStats(historyId, stats.tradeStats)
  }
  if (stats.trafficStats) {
    updates.hasTrafficData = 1
    insertOrUpdateTrafficStats(historyId, stats.trafficStats)
  }
  if (stats.conversionStats) {
    insertOrUpdateConversionStats(historyId, stats.conversionStats)
  }
  if (stats.paidTrafficStats) {
    insertOrUpdatePaidTrafficStats(historyId, stats.paidTrafficStats)
  }

  if (Object.keys(updates).length > 0) {
    db.update(monitorHistory).set(updates).where(eq(monitorHistory.id, historyId)).run()
  }

  return true
}

export function getHistoryCount(): number {
  const db = getDb()
  const result = db.select({ count: sql<number>`count(*)` }).from(monitorHistory).get() as { count: number }
  return result.count
}

export function deleteOldHistory(maxCount: number): number {
  const db = getDb()
  const count = getHistoryCount()
  if (count <= maxCount) return 0

  const deleteCount = count - maxCount
  const oldest = db.select({ id: monitorHistory.id }).from(monitorHistory).orderBy(monitorHistory.startTime).limit(deleteCount).all() as { id: string }[]
  for (const row of oldest) {
    db.delete(tradeStats).where(eq(tradeStats.historyId, row.id)).run()
    db.delete(trafficStats).where(eq(trafficStats.historyId, row.id)).run()
    db.delete(conversionStats).where(eq(conversionStats.historyId, row.id)).run()
    db.delete(paidTrafficStats).where(eq(paidTrafficStats.historyId, row.id)).run()
    db.delete(monitorHistory).where(eq(monitorHistory.id, row.id)).run()
  }
  return deleteCount
}

function insertTradeStats(historyId: string, stats: LiveTradeStats): void {
  const db = getDb()
  db.insert(tradeStats).values({
    id: `${historyId}_trade`,
    historyId,
    totalOrders: stats.totalOrders,
    paidOrders: stats.paidOrders,
    totalGMV: stats.totalGMV,
    paidGMV: stats.paidGMV,
    productStats: JSON.stringify(stats.productStats),
    ordersJson: JSON.stringify(stats.orders),
    createdAt: Date.now(),
  }).run()
}

function insertOrUpdateTradeStats(historyId: string, stats: LiveTradeStats): void {
  const db = getDb()
  const existing = db.select().from(tradeStats).where(eq(tradeStats.historyId, historyId)).get()
  if (existing) {
    db.update(tradeStats).set({
      totalOrders: stats.totalOrders,
      paidOrders: stats.paidOrders,
      totalGMV: stats.totalGMV,
      paidGMV: stats.paidGMV,
      productStats: JSON.stringify(stats.productStats),
      ordersJson: JSON.stringify(stats.orders),
    }).where(eq(tradeStats.historyId, historyId)).run()
  } else {
    insertTradeStats(historyId, stats)
  }
}

function insertTrafficStats(historyId: string, stats: LiveTrafficStats): void {
  const db = getDb()
  db.insert(trafficStats).values({
    id: `${historyId}_traffic`,
    historyId,
    totalPV: stats.totalPV,
    feedPV: stats.feedPV,
    feedRatio: stats.feedRatio,
    squarePV: stats.squarePV,
    squareRatio: stats.squareRatio,
    searchPV: stats.searchPV,
    searchRatio: stats.searchRatio,
    videoPV: stats.videoPV,
    videoRatio: stats.videoRatio,
    otherPV: stats.otherPV,
    otherRatio: stats.otherRatio,
    createdAt: Date.now(),
  }).run()
}

function insertOrUpdateTrafficStats(historyId: string, stats: LiveTrafficStats): void {
  const db = getDb()
  const existing = db.select().from(trafficStats).where(eq(trafficStats.historyId, historyId)).get()
  if (existing) {
    db.update(trafficStats).set({
      totalPV: stats.totalPV,
      feedPV: stats.feedPV,
      feedRatio: stats.feedRatio,
      squarePV: stats.squarePV,
      squareRatio: stats.squareRatio,
      searchPV: stats.searchPV,
      searchRatio: stats.searchRatio,
      videoPV: stats.videoPV,
      videoRatio: stats.videoRatio,
      otherPV: stats.otherPV,
      otherRatio: stats.otherRatio,
    }).where(eq(trafficStats.historyId, historyId)).run()
  } else {
    insertTrafficStats(historyId, stats)
  }
}

function insertConversionStats(historyId: string, stats: LiveConversionStats): void {
  const db = getDb()
  db.insert(conversionStats).values({
    id: `${historyId}_conversion`,
    historyId,
    uvValue: stats.uvValue,
    fanGMVRatio: stats.fanGMVRatio,
    fanBuyerCount: stats.fanBuyerCount,
    avgOrderPrice: stats.avgOrderPrice,
    orderConversionRate: stats.orderConversionRate,
    payAmt: stats.payAmt,
    payCnt: stats.payCnt,
    payUcnt: stats.payUcnt,
    gpm: stats.gpm,
    viewUv: stats.viewUv,
    onlineUserCnt: stats.onlineUserCnt,
    viewingRate: stats.viewingRate,
    interactionRate: stats.interactionRate,
    perCapitaViewingTime: stats.perCapitaViewingTime,
    attentionRate: stats.attentionRate,
    incrFansCnt: stats.incrFansCnt,
    commentCnt: stats.commentCnt,
    newPayAmt: stats.newPayAmt,
    createdAt: Date.now(),
  }).run()
}

function insertOrUpdateConversionStats(historyId: string, stats: LiveConversionStats): void {
  const db = getDb()
  const existing = db.select().from(conversionStats).where(eq(conversionStats.historyId, historyId)).get()
  if (existing) {
    db.update(conversionStats).set({
      uvValue: stats.uvValue,
      fanGMVRatio: stats.fanGMVRatio,
      fanBuyerCount: stats.fanBuyerCount,
      avgOrderPrice: stats.avgOrderPrice,
      orderConversionRate: stats.orderConversionRate,
      payAmt: stats.payAmt,
      payCnt: stats.payCnt,
      payUcnt: stats.payUcnt,
      gpm: stats.gpm,
      viewUv: stats.viewUv,
      onlineUserCnt: stats.onlineUserCnt,
      viewingRate: stats.viewingRate,
      interactionRate: stats.interactionRate,
      perCapitaViewingTime: stats.perCapitaViewingTime,
      attentionRate: stats.attentionRate,
      incrFansCnt: stats.incrFansCnt,
      commentCnt: stats.commentCnt,
      newPayAmt: stats.newPayAmt,
    }).where(eq(conversionStats.historyId, historyId)).run()
  } else {
    insertConversionStats(historyId, stats)
  }
}

function insertPaidTrafficStats(historyId: string, stats: LivePaidTrafficStats): void {
  const db = getDb()
  db.insert(paidTrafficStats).values({
    id: `${historyId}_paid_traffic`,
    historyId,
    paidPV: stats.paidPV,
    paidRatio: stats.paidRatio,
    cost: stats.cost,
    directGMV: stats.directGMV,
    directROI: stats.directROI,
    overallROI: stats.overallROI,
    createdAt: Date.now(),
  }).run()
}

function insertOrUpdatePaidTrafficStats(historyId: string, stats: LivePaidTrafficStats): void {
  const db = getDb()
  const existing = db.select().from(paidTrafficStats).where(eq(paidTrafficStats.historyId, historyId)).get()
  if (existing) {
    db.update(paidTrafficStats).set({
      paidPV: stats.paidPV,
      paidRatio: stats.paidRatio,
      cost: stats.cost,
      directGMV: stats.directGMV,
      directROI: stats.directROI,
      overallROI: stats.overallROI,
    }).where(eq(paidTrafficStats.historyId, historyId)).run()
  } else {
    insertPaidTrafficStats(historyId, stats)
  }
}

function rowToRecord(row: MonitorHistoryRow): MonitorHistoryRecord {
  const record: MonitorHistoryRecord = {
    id: row.id,
    targetId: row.targetId,
    platform: row.platform as MonitorPlatform,
    hostName: row.hostName,
    startTime: row.startTime,
    endTime: row.endTime ?? undefined,
    duration: row.durationSeconds ?? undefined,
    recordingFile: row.recordingFile ?? undefined,
  }

  if (row.hasTradeData) {
    const db = getDb()
    const ts = db.select().from(tradeStats).where(eq(tradeStats.historyId, row.id)).get() as any
    if (ts) {
      record.tradeStats = {
        totalOrders: ts.totalOrders,
        paidOrders: ts.paidOrders,
        totalGMV: ts.totalGMV,
        paidGMV: ts.paidGMV,
        productStats: ts.productStats ? JSON.parse(ts.productStats) : [],
        orders: ts.ordersJson ? JSON.parse(ts.ordersJson) : [],
      }
    }
  }

  if (row.hasTrafficData) {
    const db = getDb()
    const ts = db.select().from(trafficStats).where(eq(trafficStats.historyId, row.id)).get() as any
    if (ts) {
      record.trafficStats = {
        totalPV: ts.totalPV,
        feedPV: ts.feedPV,
        feedRatio: ts.feedRatio,
        squarePV: ts.squarePV,
        squareRatio: ts.squareRatio,
        searchPV: ts.searchPV,
        searchRatio: ts.searchRatio,
        videoPV: ts.videoPV,
        videoRatio: ts.videoRatio,
        otherPV: ts.otherPV,
        otherRatio: ts.otherRatio,
      }
    }
  }

  {
    const db = getDb()
    const cs = db.select().from(conversionStats).where(eq(conversionStats.historyId, row.id)).get() as any
    if (cs) {
        record.conversionStats = {
          uvValue: cs.uvValue ?? 0,
          fanGMVRatio: cs.fanGMVRatio ?? 0,
          fanBuyerCount: cs.fanBuyerCount ?? 0,
          avgOrderPrice: cs.avgOrderPrice ?? 0,
          orderConversionRate: cs.orderConversionRate ?? 0,
          payAmt: cs.payAmt ?? 0,
          payCnt: cs.payCnt ?? 0,
          payUcnt: cs.payUcnt ?? 0,
          gpm: cs.gpm ?? 0,
          viewUv: cs.viewUv ?? 0,
          onlineUserCnt: cs.onlineUserCnt ?? 0,
          viewingRate: cs.viewingRate ?? 0,
          interactionRate: cs.interactionRate ?? 0,
          perCapitaViewingTime: cs.perCapitaViewingTime ?? 0,
          attentionRate: cs.attentionRate ?? 0,
          incrFansCnt: cs.incrFansCnt ?? 0,
          commentCnt: cs.commentCnt ?? 0,
          newPayAmt: cs.newPayAmt ?? 0,
        }
      }
  }

  return record
}
