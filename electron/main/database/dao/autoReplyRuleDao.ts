import { eq, desc } from 'drizzle-orm'
import { getDb } from '../init'
import { autoReplyRules } from '../schema'

export interface AutoReplyRuleRow {
  id: string
  accountId: string
  name: string
  keywords: string
  matchMode: string
  replyContent: string
  isEnabled: number
  priority: number
  createdAt: number
  updatedAt: number
}

export interface AutoReplyRuleData {
  id: string
  accountId: string
  name: string
  keywords: string[]
  matchMode: 'exact' | 'contains'
  replyContent: string
  isEnabled: boolean
  priority: number
  createdAt: number
  updatedAt: number
}

function rowToData(row: AutoReplyRuleRow): AutoReplyRuleData {
  return {
    id: row.id,
    accountId: row.accountId,
    name: row.name,
    keywords: JSON.parse(row.keywords),
    matchMode: row.matchMode as 'exact' | 'contains',
    replyContent: row.replyContent,
    isEnabled: row.isEnabled === 1,
    priority: row.priority,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  }
}

export function getRulesByAccount(accountId: string): AutoReplyRuleData[] {
  const db = getDb()
  const rows = db
    .select()
    .from(autoReplyRules)
    .where(eq(autoReplyRules.accountId, accountId))
    .orderBy(desc(autoReplyRules.priority), desc(autoReplyRules.createdAt))
    .all() as AutoReplyRuleRow[]
  return rows.map(rowToData)
}

export function insertRule(data: Omit<AutoReplyRuleData, 'id' | 'createdAt' | 'updatedAt'>): AutoReplyRuleData {
  const db = getDb()
  const now = Date.now()
  const id = crypto.randomUUID()
  db.insert(autoReplyRules).values({
    id,
    accountId: data.accountId,
    name: data.name,
    keywords: JSON.stringify(data.keywords),
    matchMode: data.matchMode,
    replyContent: data.replyContent,
    isEnabled: data.isEnabled ? 1 : 0,
    priority: data.priority,
    createdAt: now,
    updatedAt: now,
  }).run()
  return {
    id,
    ...data,
    createdAt: now,
    updatedAt: now,
  }
}

export function updateRule(id: string, updates: Partial<AutoReplyRuleData>): boolean {
  const db = getDb()
  const data: Record<string, unknown> = { updatedAt: Date.now() }
  if (updates.name !== undefined) data.name = updates.name
  if (updates.keywords !== undefined) data.keywords = JSON.stringify(updates.keywords)
  if (updates.matchMode !== undefined) data.matchMode = updates.matchMode
  if (updates.replyContent !== undefined) data.replyContent = updates.replyContent
  if (updates.isEnabled !== undefined) data.isEnabled = updates.isEnabled ? 1 : 0
  if (updates.priority !== undefined) data.priority = updates.priority
  const result = db.update(autoReplyRules).set(data).where(eq(autoReplyRules.id, id)).run()
  return result.changes > 0
}

export function deleteRule(id: string): boolean {
  const db = getDb()
  const result = db.delete(autoReplyRules).where(eq(autoReplyRules.id, id)).run()
  return result.changes > 0
}

export function deleteRulesByAccount(accountId: string): number {
  const db = getDb()
  const rules = getRulesByAccount(accountId)
  for (const rule of rules) {
    db.delete(autoReplyRules).where(eq(autoReplyRules.id, rule.id)).run()
  }
  return rules.length
}
