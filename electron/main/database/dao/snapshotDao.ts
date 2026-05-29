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

export function insertSnapshot(data: Omit<SnapshotData, 'id' | 'createdAt'>): SnapshotData {
  const db = getDb()
  const now = Date.now()
  const id = `${data.targetId}_${data.timestamp}`
  db.insert(liveRoomSnapshots).values({
    id,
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
    rawData: data.rawData ? JSON.stringify(data.rawData) : null,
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
        targetId: item.targetId,
        timestamp: item.timestamp,
        viewerCount: item.viewerCount,
        likeCount: item.likeCount,
        followerCount: item.followerCount,
        giftAmount: item.giftAmount,
        commentCount: item.commentCount,
        orderCount: item.orderCount,
        onlineCount: item.onlineCount,
        totalUserCount: item.totalUserCount,
        rawData: item.rawData ? JSON.stringify(item.rawData) : null,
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
