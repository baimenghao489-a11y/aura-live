import { eq } from 'drizzle-orm'
import { getDb } from '../init'
import { monitorTargets } from '../schema'

export interface MonitorTargetRow {
  id: string
  accountId: string | null
  platform: string
  url: string
  hostName: string
  alias: string | null
  intervalSeconds: number
  enableRecording: number
  tags: string | null
  isRunning: number
  notifyLiveStart: number
  notifyLiveEnd: number
  notifyReview: number
  createdAt: number
  updatedAt: number
}

function rowToTarget(row: MonitorTargetRow): LiveMonitorTarget {
  return {
    id: row.id,
    platform: row.platform as MonitorPlatform,
    url: row.url,
    hostName: row.hostName,
    alias: row.alias ?? undefined,
    interval: row.intervalSeconds,
    enableRecording: row.enableRecording === 1,
    tags: row.tags ? JSON.parse(row.tags) : undefined,
    notifyOnLiveStart: row.notifyLiveStart === 1,
    notifyOnLiveEnd: row.notifyLiveEnd === 1,
    notifyOnReview: row.notifyReview === 1,
    createdAt: row.createdAt,
  }
}

export function getAllTargets(): LiveMonitorTarget[] {
  const db = getDb()
  const rows = db.select().from(monitorTargets).all() as MonitorTargetRow[]
  return rows.map(rowToTarget)
}

export function getTargetById(id: string): LiveMonitorTarget | null {
  const db = getDb()
  const row = db.select().from(monitorTargets).where(eq(monitorTargets.id, id)).get() as MonitorTargetRow | undefined
  return row ? rowToTarget(row) : null
}

export function insertTarget(target: LiveMonitorTarget): LiveMonitorTarget {
  const db = getDb()
  const now = Date.now()
  const existing = getTargetById(target.id)
  if (existing) {
    updateTarget(target.id, target)
    return target
  }
  db.insert(monitorTargets).values({
    id: target.id,
    accountId: null,
    platform: target.platform,
    url: target.url,
    hostName: target.hostName,
    alias: target.alias ?? null,
    intervalSeconds: target.interval ?? 30,
    enableRecording: target.enableRecording ? 1 : 0,
    tags: target.tags ? JSON.stringify(target.tags) : null,
    isRunning: 0,
    notifyLiveStart: target.notifyOnLiveStart ? 1 : 0,
    notifyLiveEnd: target.notifyOnLiveEnd ? 1 : 0,
    notifyReview: target.notifyOnReview ? 1 : 0,
    createdAt: target.createdAt || now,
    updatedAt: now,
  }).run()
  return target
}

export function updateTarget(id: string, updates: Partial<LiveMonitorTarget>): boolean {
  const db = getDb()
  const data: Record<string, unknown> = { updatedAt: Date.now() }
  if (updates.platform !== undefined) data.platform = updates.platform
  if (updates.url !== undefined) data.url = updates.url
  if (updates.hostName !== undefined) data.hostName = updates.hostName
  if (updates.alias !== undefined) data.alias = updates.alias
  if (updates.interval !== undefined) data.intervalSeconds = updates.interval
  if (updates.enableRecording !== undefined) data.enableRecording = updates.enableRecording ? 1 : 0
  if (updates.tags !== undefined) data.tags = JSON.stringify(updates.tags)
  if (updates.notifyOnLiveStart !== undefined) data.notifyLiveStart = updates.notifyOnLiveStart ? 1 : 0
  if (updates.notifyOnLiveEnd !== undefined) data.notifyLiveEnd = updates.notifyOnLiveEnd ? 1 : 0
  if (updates.notifyOnReview !== undefined) data.notifyReview = updates.notifyOnReview ? 1 : 0
  const result = db.update(monitorTargets).set(data).where(eq(monitorTargets.id, id)).run()
  return result.changes > 0
}

export function deleteTarget(id: string): boolean {
  const db = getDb()
  const result = db.delete(monitorTargets).where(eq(monitorTargets.id, id)).run()
  return result.changes > 0
}

export function setTargetRunning(id: string, running: boolean): void {
  const db = getDb()
  db.update(monitorTargets).set({ isRunning: running ? 1 : 0, updatedAt: Date.now() }).where(eq(monitorTargets.id, id)).run()
}

export function getRunningTargets(): LiveMonitorTarget[] {
  const db = getDb()
  const rows = db.select().from(monitorTargets).where(eq(monitorTargets.isRunning, 1)).all() as MonitorTargetRow[]
  return rows.map(rowToTarget)
}

export function getAllTargetsWithStatus(): { targets: LiveMonitorTarget[]; monitoringIds: string[] } {
  const targets = getAllTargets()
  const monitoringIds = targets.filter(t => {
    const row = getDb().select().from(monitorTargets).where(eq(monitorTargets.id, t.id)).get() as MonitorTargetRow | undefined
    return row?.isRunning === 1
  }).map(t => t.id)
  return { targets, monitoringIds }
}
