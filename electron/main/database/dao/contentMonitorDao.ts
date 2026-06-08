import { eq, desc, and, sql } from 'drizzle-orm'
import { getDb } from '../init'
import { contentMonitorTargets, contentMonitorRecords } from '../schema'

export interface ContentMonitorTargetRow {
  id: string
  platform: string
  authorId: string
  authorName: string
  avatarUrl: string | null
  homeUrl: string | null
  checkIntervalSeconds: number
  isEnabled: number
  isNotify: number
  notifyScheduleTime: string | null
  lastCheckAt: number | null
  createdAt: number
  updatedAt: number
}

export interface ContentMonitorTargetData {
  id: string
  platform: string
  authorId: string
  authorName: string
  avatarUrl?: string
  homeUrl?: string
  checkIntervalSeconds: number
  isEnabled: boolean
  lastCheckAt?: number
  isNotify: boolean
  notifyScheduleTime?: string
  createdAt: number
  updatedAt: number
}

export interface ContentMonitorRecordRow {
  id: string
  targetId: string
  platform: string
  authorId: string
  authorName: string
  contentId: string
  contentType: string | null
  title: string | null
  description: string | null
  contentUrl: string | null
  picUrl: string | null
  downloadUrl: string | null
  isDownloaded: number
  publishedAt: number | null
  isNotified: number
  createdAt: number
}

export interface ContentMonitorRecordData {
  id: string
  targetId: string
  platform: string
  authorId: string
  authorName: string
  contentId: string
  contentType?: string
  title?: string
  description?: string
  contentUrl?: string
  picUrl?: string
  downloadUrl?: string
  isDownloaded: boolean
  publishedAt?: number
  isNotified: boolean
  createdAt: number
}

function targetRowToData(row: ContentMonitorTargetRow): ContentMonitorTargetData {
  return {
    id: row.id,
    platform: row.platform,
    authorId: row.authorId,
    authorName: row.authorName,
    avatarUrl: row.avatarUrl || undefined,
    homeUrl: row.homeUrl || undefined,
    checkIntervalSeconds: row.checkIntervalSeconds,
    isEnabled: row.isEnabled === 1,
    lastCheckAt: row.lastCheckAt || undefined,
    isNotify: row.isNotify !== 0,
    notifyScheduleTime: row.notifyScheduleTime || undefined,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  }
}

function recordRowToData(row: ContentMonitorRecordRow): ContentMonitorRecordData {
  return {
    id: row.id,
    targetId: row.targetId,
    platform: row.platform,
    authorId: row.authorId,
    authorName: row.authorName,
    contentId: row.contentId,
    contentType: row.contentType || undefined,
    title: row.title || undefined,
    description: row.description || undefined,
    contentUrl: row.contentUrl || undefined,
    picUrl: row.picUrl || undefined,
    downloadUrl: row.downloadUrl || undefined,
    isDownloaded: row.isDownloaded === 1,
    publishedAt: row.publishedAt || undefined,
    isNotified: row.isNotified === 1,
    createdAt: row.createdAt,
  }
}

export function getAllTargets(): ContentMonitorTargetData[] {
  const db = getDb()
  const rows = db
    .select()
    .from(contentMonitorTargets)
    .orderBy(desc(contentMonitorTargets.updatedAt))
    .all() as ContentMonitorTargetRow[]
  return rows.map(targetRowToData)
}

export function getEnabledTargets(): ContentMonitorTargetData[] {
  return getAllTargets().filter(t => t.isEnabled)
}

export function getTargetById(id: string): ContentMonitorTargetData | null {
  const db = getDb()
  const row = db
    .select()
    .from(contentMonitorTargets)
    .where(eq(contentMonitorTargets.id, id))
    .get() as ContentMonitorTargetRow | undefined
  return row ? targetRowToData(row) : null
}

export function insertTarget(data: {
  platform: string
  authorId: string
  authorName: string
  avatarUrl?: string
  homeUrl?: string
  checkIntervalSeconds?: number
  isEnabled?: boolean
  isNotify?: boolean
  notifyScheduleTime?: string
}): ContentMonitorTargetData {
  const db = getDb()
  const now = Date.now()
  const id = crypto.randomUUID()
  db.insert(contentMonitorTargets).values({
    id,
    platform: data.platform,
    authorId: data.authorId,
    authorName: data.authorName,
    avatarUrl: data.avatarUrl || null,
    homeUrl: data.homeUrl || null,
    checkIntervalSeconds: data.checkIntervalSeconds ?? 300,
    isEnabled: data.isEnabled !== false ? 1 : 0,
    isNotify: data.isNotify !== false ? 1 : 0,
    notifyScheduleTime: data.notifyScheduleTime || null,
    lastCheckAt: null,
    createdAt: now,
    updatedAt: now,
  }).run()
  return {
    id, platform: data.platform, authorId: data.authorId, authorName: data.authorName,
    avatarUrl: data.avatarUrl, homeUrl: data.homeUrl,
    checkIntervalSeconds: data.checkIntervalSeconds ?? 300,
    isEnabled: data.isEnabled !== false, isNotify: data.isNotify !== false,
    notifyScheduleTime: data.notifyScheduleTime, lastCheckAt: undefined,
    createdAt: now, updatedAt: now,
  }
}

export function updateTarget(id: string, updates: Partial<ContentMonitorTargetData>): boolean {
  const db = getDb()
  const data: Record<string, unknown> = { updatedAt: Date.now() }
  if (updates.authorName !== undefined) data.authorName = updates.authorName
  if (updates.avatarUrl !== undefined) data.avatarUrl = updates.avatarUrl || null
  if (updates.homeUrl !== undefined) data.homeUrl = updates.homeUrl || null
  if (updates.checkIntervalSeconds !== undefined) data.checkIntervalSeconds = updates.checkIntervalSeconds
  if (updates.isEnabled !== undefined) data.isEnabled = updates.isEnabled ? 1 : 0
  if (updates.isNotify !== undefined) data.isNotify = updates.isNotify ? 1 : 0
  if (updates.notifyScheduleTime !== undefined) data.notifyScheduleTime = updates.notifyScheduleTime || null
  const result = db.update(contentMonitorTargets).set(data).where(eq(contentMonitorTargets.id, id)).run()
  return result.changes > 0
}

export function updateTargetLastCheck(id: string): void {
  const db = getDb()
  db.update(contentMonitorTargets)
    .set({ lastCheckAt: Date.now(), updatedAt: Date.now() })
    .where(eq(contentMonitorTargets.id, id))
    .run()
}

export function deleteTarget(id: string): boolean {
  const db = getDb()
  db.delete(contentMonitorRecords).where(eq(contentMonitorRecords.targetId, id)).run()
  const result = db.delete(contentMonitorTargets).where(eq(contentMonitorTargets.id, id)).run()
  return result.changes > 0
}

export function getRecordsByTarget(targetId: string, limit: number = 50, offset: number = 0): ContentMonitorRecordData[] {
  const db = getDb()
  const rows = db
    .select()
    .from(contentMonitorRecords)
    .where(eq(contentMonitorRecords.targetId, targetId))
    .orderBy(desc(contentMonitorRecords.publishedAt), desc(contentMonitorRecords.createdAt))
    .limit(limit)
    .offset(offset)
    .all() as ContentMonitorRecordRow[]
  return rows.map(recordRowToData)
}

export function getRecordCountByTarget(targetId: string): number {
  const db = getDb()
  const result = db
    .select({ count: sql<number>`count(*)` })
    .from(contentMonitorRecords)
    .where(eq(contentMonitorRecords.targetId, targetId))
    .get() as { count: number } | undefined
  return result?.count ?? 0
}

export function getRecordsByContentIds(targetId: string, contentIds: string[]): ContentMonitorRecordData[] {
  if (contentIds.length === 0) return []
  const db = getDb()
  const rows = db
    .select()
    .from(contentMonitorRecords)
    .where(
      and(
        eq(contentMonitorRecords.targetId, targetId),
        sql`${contentMonitorRecords.contentId} IN (${contentIds.join(',')})`,
      ),
    )
    .all() as ContentMonitorRecordRow[]
  return rows.map(recordRowToData)
}

export function insertRecord(data: Omit<ContentMonitorRecordData, 'id' | 'createdAt' | 'isNotified'>): ContentMonitorRecordData {
  const db = getDb()
  const now = Date.now()
  const id = crypto.randomUUID()
  db.insert(contentMonitorRecords).values({
    id,
    targetId: data.targetId,
    platform: data.platform,
    authorId: data.authorId,
    authorName: data.authorName,
    contentId: data.contentId,
    contentType: data.contentType || null,
    title: data.title || null,
    description: data.description || null,
    contentUrl: data.contentUrl || null,
    picUrl: data.picUrl || null,
    downloadUrl: data.downloadUrl || null,
    isDownloaded: 0,
    publishedAt: data.publishedAt || null,
    isNotified: 1,
    createdAt: now,
  }).run()
  return { ...data, id, isDownloaded: false, isNotified: true, createdAt: now }
}

export function markRecordDownloaded(id: string): void {
  const db = getDb()
  db.update(contentMonitorRecords).set({ isDownloaded: 1 }).where(eq(contentMonitorRecords.id, id)).run()
}

export function recordExists(targetId: string, contentId: string): boolean {
  const db = getDb()
  const row = db
    .select()
    .from(contentMonitorRecords)
    .where(and(eq(contentMonitorRecords.targetId, targetId), eq(contentMonitorRecords.contentId, contentId)))
    .get() as ContentMonitorRecordRow | undefined
  return !!row
}

export function getUnnotifiedRecords(): ContentMonitorRecordData[] {
  const db = getDb()
  const rows = db
    .select()
    .from(contentMonitorRecords)
    .where(eq(contentMonitorRecords.isNotified, 0))
    .all() as ContentMonitorRecordRow[]
  return rows.map(recordRowToData)
}

export function markRecordNotified(id: string): void {
  const db = getDb()
  db.update(contentMonitorRecords).set({ isNotified: 1 }).where(eq(contentMonitorRecords.id, id)).run()
}

export function deleteOldRecords(targetId: string, keepCount: number = 200): void {
  const db = getDb()
  const ids = db
    .select({ id: contentMonitorRecords.id })
    .from(contentMonitorRecords)
    .where(eq(contentMonitorRecords.targetId, targetId))
    .orderBy(desc(contentMonitorRecords.createdAt))
    .limit(-1)
    .offset(keepCount)
    .all() as { id: string }[]

  if (ids.length > 0) {
    const idList = ids.map(r => `'${r.id}'`).join(',')
    db.run(sql`DELETE FROM ${contentMonitorRecords} WHERE id IN (${idList})`)
  }
}
