import { eq, desc, and } from 'drizzle-orm'
import { getDb } from '../init'
import { chatSessions } from '../schema'

export interface ChatSessionRow {
  id: string
  type: string
  title: string
  createdAt: number
  updatedAt: number
}

export interface ChatSessionData {
  id: string
  type: 'chat' | 'autoReply'
  title: string
  createdAt: number
  updatedAt: number
}

function rowToData(row: ChatSessionRow): ChatSessionData {
  return {
    id: row.id,
    type: row.type as 'chat' | 'autoReply',
    title: row.title,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  }
}

export function getSessionsByType(type: string): ChatSessionData[] {
  const db = getDb()
  const rows = db
    .select()
    .from(chatSessions)
    .where(eq(chatSessions.type, type))
    .orderBy(desc(chatSessions.updatedAt))
    .all() as ChatSessionRow[]
  return rows.map(rowToData)
}

export function getSessionById(id: string): ChatSessionData | null {
  const db = getDb()
  const row = db
    .select()
    .from(chatSessions)
    .where(eq(chatSessions.id, id))
    .get() as ChatSessionRow | undefined
  return row ? rowToData(row) : null
}

export function createSession(type: 'chat' | 'autoReply', title: string, id?: string): ChatSessionData {
  const db = getDb()
  const now = Date.now()
  const sessionId = id || crypto.randomUUID()
  db.insert(chatSessions).values({
    id: sessionId,
    type,
    title,
    createdAt: now,
    updatedAt: now,
  }).run()
  return {
    id: sessionId,
    type,
    title,
    createdAt: now,
    updatedAt: now,
  }
}

export function updateSession(id: string, data: Partial<Omit<ChatSessionData, 'id' | 'type' | 'createdAt'>>): boolean {
  const db = getDb()
  const result = db
    .update(chatSessions)
    .set({
      ...data,
      updatedAt: Date.now(),
    })
    .where(eq(chatSessions.id, id))
    .run()
  return result.changes > 0
}

export function deleteSession(id: string): boolean {
  const db = getDb()
  const result = db.delete(chatSessions).where(eq(chatSessions.id, id)).run()
  return result.changes > 0
}

export function deleteSessionsByType(type: string): number {
  const db = getDb()
  const result = db.delete(chatSessions).where(eq(chatSessions.type, type)).run()
  return result.changes
}