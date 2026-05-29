import { eq } from 'drizzle-orm'
import { getDb } from '../init'
import { notifyChannels } from '../schema'

export interface NotifyChannelRecord {
  id: string
  name: string
  channelType: string
  configJson: string
  isEnabled: number
  notifyOn: string
  createdAt: number
  updatedAt: number
}

export interface NotifyChannelData {
  id: string
  name: string
  channelType: string
  config: Record<string, string>
  isEnabled: boolean
  notifyOn: string
}

function rowToData(row: NotifyChannelRecord): NotifyChannelData {
  return {
    id: row.id,
    name: row.name,
    channelType: row.channelType,
    config: JSON.parse(row.configJson),
    isEnabled: row.isEnabled === 1,
    notifyOn: row.notifyOn,
  }
}

export function getAllChannels(): NotifyChannelData[] {
  const db = getDb()
  const rows = db.select().from(notifyChannels).all() as NotifyChannelRecord[]
  return rows.map(rowToData)
}

export function getEnabledChannels(): NotifyChannelData[] {
  return getAllChannels().filter(c => c.isEnabled)
}

export function getChannelById(id: string): NotifyChannelData | null {
  const db = getDb()
  const row = db.select().from(notifyChannels).where(eq(notifyChannels.id, id)).get() as NotifyChannelRecord | undefined
  return row ? rowToData(row) : null
}

export function insertChannel(data: Omit<NotifyChannelData, 'id'>): NotifyChannelData {
  const db = getDb()
  const id = `${data.channelType}_${Date.now()}`
  const now = Date.now()
  db.insert(notifyChannels).values({
    id,
    name: data.name,
    channelType: data.channelType,
    configJson: JSON.stringify(data.config),
    isEnabled: data.isEnabled ? 1 : 0,
    notifyOn: data.notifyOn,
    createdAt: now,
    updatedAt: now,
  }).run()
  return { ...data, id }
}

export function updateChannel(id: string, updates: Partial<NotifyChannelData>): boolean {
  const db = getDb()
  const data: Record<string, unknown> = { updatedAt: Date.now() }
  if (updates.name !== undefined) data.name = updates.name
  if (updates.config !== undefined) data.configJson = JSON.stringify(updates.config)
  if (updates.isEnabled !== undefined) data.isEnabled = updates.isEnabled ? 1 : 0
  if (updates.notifyOn !== undefined) data.notifyOn = updates.notifyOn
  const result = db.update(notifyChannels).set(data).where(eq(notifyChannels.id, id)).run()
  return result.changes > 0
}

export function deleteChannel(id: string): boolean {
  const db = getDb()
  const result = db.delete(notifyChannels).where(eq(notifyChannels.id, id)).run()
  return result.changes > 0
}
