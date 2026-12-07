import { eq, desc } from 'drizzle-orm'
import { getDb } from '../init'
import { chatHistories } from '../schema'

export interface ChatHistoryRow {
  id: string
  sessionId: string
  type: string
  role: string
  content: string
  provider: string | null
  model: string | null
  tokenUsed: number | null
  createdAt: number
}

export interface ChatHistoryData {
  id: string
  sessionId: string
  type: 'chat' | 'autoReply'
  role: 'user' | 'assistant' | 'system'
  content: string
  provider: string | null
  model: string | null
  tokenUsed: number | null
  createdAt: number
}

function rowToData(row: ChatHistoryRow): ChatHistoryData {
  return {
    id: row.id,
    sessionId: row.sessionId,
    type: row.type as 'chat' | 'autoReply',
    role: row.role as 'user' | 'assistant' | 'system',
    content: row.content,
    provider: row.provider,
    model: row.model,
    tokenUsed: row.tokenUsed,
    createdAt: row.createdAt,
  }
}

export function getHistoryByType(type: string, limit: number = 100): ChatHistoryData[] {
  const db = getDb()
  const rows = db
    .select()
    .from(chatHistories)
    .where(eq(chatHistories.type, type))
    .orderBy(desc(chatHistories.createdAt))
    .limit(limit)
    .all() as ChatHistoryRow[]
  return rows.map(rowToData).reverse()
}

export function getHistoryBySessionId(sessionId: string): ChatHistoryData[] {
  const db = getDb()
  const rows = db
    .select()
    .from(chatHistories)
    .where(eq(chatHistories.sessionId, sessionId))
    .orderBy(desc(chatHistories.createdAt))
    .all() as ChatHistoryRow[]
  return rows.map(rowToData).reverse()
}

export function insertHistory(data: Omit<ChatHistoryData, 'id' | 'createdAt'>): ChatHistoryData {
  const db = getDb()
  const now = Date.now()
  const id = crypto.randomUUID()
  db.insert(chatHistories).values({
    id,
    sessionId: data.sessionId,
    type: data.type,
    role: data.role,
    content: data.content,
    provider: data.provider,
    model: data.model,
    tokenUsed: data.tokenUsed,
    createdAt: now,
  }).run()
  return {
    id,
    ...data,
    createdAt: now,
  }
}

export function clearHistoryByType(type: string): number {
  const db = getDb()
  const result = db.delete(chatHistories).where(eq(chatHistories.type, type)).run()
  return result.changes
}

export function clearHistoryBySessionId(sessionId: string): number {
  const db = getDb()
  const result = db.delete(chatHistories).where(eq(chatHistories.sessionId, sessionId)).run()
  return result.changes
}

export function deleteHistory(id: string): boolean {
  const db = getDb()
  const result = db.delete(chatHistories).where(eq(chatHistories.id, id)).run()
  return result.changes > 0
}
