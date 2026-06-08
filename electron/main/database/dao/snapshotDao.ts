import { eq, desc, between, and } from 'drizzle-orm'
import { getDb } from '../init'
import { liveRoomSnapshots } from '../schema'

export interface SnapshotRow {
  id: string
  targetId: string
  timestamp: number
  viewerCount: number | null
  likeCount: number | null
  followerCount: number | null
  giftAmount: number | null
  commentCount: number | null
  orderCount: number | null
  onlineCount: number | null
  totalUserCount: number | null
  // 罗盘经营数据
  totalPV: number | null
  feedRatio: number | null
  feedPV: number | null
  squareRatio: number | null
  squarePV: number | null
  searchRatio: number | null
  searchPV: number | null
  videoRatio: number | null
  videoPV: number | null
  otherRatio: number | null
  otherPV: number | null
  uvValue: number | null
  payAmt: number | null
  payCnt: number | null
  gpm: number | null
  avgOrderPrice: number | null
  orderConversionRate: number | null
  paidPV: number | null
  paidRatio: number | null
  paidCost: number | null
  paidDirectGMV: number | null
  paidDirectROI: number | null
  paidOverallROI: number | null
  rawData: string | null
  createdAt: number
}

export interface SnapshotData {
  id: string
  targetId: string
  timestamp: number
  viewerCount: number | null
  likeCount: number | null
  followerCount: number | null
  giftAmount: number | null
  commentCount: number | null
  orderCount: number | null
  onlineCount: number | null
  totalUserCount: number | null
  // 罗盘经营数据
  totalPV: number | null
  feedRatio: number | null
  feedPV: number | null
  squareRatio: number | null
  squarePV: number | null
  searchRatio: number | null
  searchPV: number | null
  videoRatio: number | null
  videoPV: number | null
  otherRatio: number | null
  otherPV: number | null
  uvValue: number | null
  payAmt: number | null
  payCnt: number | null
  gpm: number | null
  avgOrderPrice: number | null
  orderConversionRate: number | null
  paidPV: number | null
  paidRatio: number | null
  paidCost: number | null
  paidDirectGMV: number | null
  paidDirectROI: number | null
  paidOverallROI: number | null
  rawData: Record<string, unknown> | null
  createdAt: number
}

function rowToData(row: SnapshotRow): SnapshotData {
  return {
    id: row.id,
    targetId: row.targetId,
    timestamp: row.timestamp,
    viewerCount: row.viewerCount,
    likeCount: row.likeCount,
    followerCount: row.followerCount,
    giftAmount: row.giftAmount,
    commentCount: row.commentCount,
    orderCount: row.orderCount,
    onlineCount: row.onlineCount,
    totalUserCount: row.totalUserCount,
    totalPV: row.totalPV,
    feedRatio: row.feedRatio,
    feedPV: row.feedPV,
    squareRatio: row.squareRatio,
    squarePV: row.squarePV,
    searchRatio: row.searchRatio,
    searchPV: row.searchPV,
    videoRatio: row.videoRatio,
    videoPV: row.videoPV,
    otherRatio: row.otherRatio,
    otherPV: row.otherPV,
    uvValue: row.uvValue,
    payAmt: row.payAmt,
    payCnt: row.payCnt,
    gpm: row.gpm,
    avgOrderPrice: row.avgOrderPrice,
    orderConversionRate: row.orderConversionRate,
    paidPV: row.paidPV,
    paidRatio: row.paidRatio,
    paidCost: row.paidCost,
    paidDirectGMV: row.paidDirectGMV,
    paidDirectROI: row.paidDirectROI,
    paidOverallROI: row.paidOverallROI,
    rawData: row.rawData ? JSON.parse(row.rawData) : null,
    createdAt: row.createdAt,
  }
}

export function getSnapshotsByTarget(targetId: string, limit: number = 100): SnapshotData[] {
  const db = getDb()
  const rows = db
    .select()
    .from(liveRoomSnapshots)
    .where(eq(liveRoomSnapshots.targetId, targetId))
    .orderBy(desc(liveRoomSnapshots.timestamp))
    .limit(limit)
    .all() as SnapshotRow[]
  return rows.map(rowToData).reverse()
}

export function getSnapshotsByTimeRange(targetId: string, startTime: number, endTime: number): SnapshotData[] {
  const db = getDb()
  const rows = db
    .select()
    .from(liveRoomSnapshots)
    .where(and(
      eq(liveRoomSnapshots.targetId, targetId),
      between(liveRoomSnapshots.timestamp, startTime, endTime),
    ))
    .orderBy(liveRoomSnapshots.timestamp)
    .all() as SnapshotRow[]
  return rows.map(rowToData)
}

function toDbValues(data: Omit<SnapshotData, 'id' | 'createdAt'>) {
  return {
    targetId: data.targetId,
    timestamp: data.timestamp,
    viewerCount: data.viewerCount,
    likeCount: data.likeCount,
    followerCount: data.followerCount,
    giftAmount: data.giftAmount,
    commentCount: data.commentCount,
    orderCount: data.orderCount,
    onlineCount: data.onlineCount,
    totalUserCount: data.totalUserCount,
    totalPV: data.totalPV,
    feedRatio: data.feedRatio,
    feedPV: data.feedPV,
    squareRatio: data.squareRatio,
    squarePV: data.squarePV,
    searchRatio: data.searchRatio,
    searchPV: data.searchPV,
    videoRatio: data.videoRatio,
    videoPV: data.videoPV,
    otherRatio: data.otherRatio,
    otherPV: data.otherPV,
    uvValue: data.uvValue,
    payAmt: data.payAmt,
    payCnt: data.payCnt,
    gpm: data.gpm,
    avgOrderPrice: data.avgOrderPrice,
    orderConversionRate: data.orderConversionRate,
    paidPV: data.paidPV,
    paidRatio: data.paidRatio,
    paidCost: data.paidCost,
    paidDirectGMV: data.paidDirectGMV,
    paidDirectROI: data.paidDirectROI,
    paidOverallROI: data.paidOverallROI,
    rawData: data.rawData ? JSON.stringify(data.rawData) : null,
  }
}

export function insertSnapshot(data: Omit<SnapshotData, 'id' | 'createdAt'>): SnapshotData {
  const db = getDb()
  const now = Date.now()
  const id = `${data.targetId}_${data.timestamp}`
  db.insert(liveRoomSnapshots).values({
    id,
    ...toDbValues(data),
    createdAt: now,
  }).run()
  return {
    id,
    ...data,
    createdAt: now,
  }
}

export function insertSnapshotsBatch(data: Omit<SnapshotData, 'id' | 'createdAt'>[]): number {
  const db = getDb()
  const now = Date.now()
  let count = 0
  for (const item of data) {
    try {
      db.insert(liveRoomSnapshots).values({
        id: `${item.targetId}_${item.timestamp}`,
        ...toDbValues(item),
        createdAt: now,
      }).run()
      count++
    } catch (err) {
      // 忽略重复插入
    }
  }
  return count
}

export function deleteSnapshotsByTarget(targetId: string): number {
  const db = getDb()
  const result = db.delete(liveRoomSnapshots).where(eq(liveRoomSnapshots.targetId, targetId)).run()
  return result.changes
}
