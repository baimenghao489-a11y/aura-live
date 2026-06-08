import { eq, desc } from 'drizzle-orm'
import { getDb } from '../init'
import { accounts } from '../schema'
import { encrypt, decrypt } from '#/utils'

export interface AccountRow {
  id: string
  platform: string
  accountName: string
  avatarUrl: string | null
  cookieEncrypted: string | null
  status: string
  tags: string | null
  contentStyle: string | null
  createdAt: number
  updatedAt: number
}

export interface AccountData {
  id: string
  platform: string
  accountName: string
  avatarUrl: string | null
  cookie: string | null
  status: 'active' | 'inactive'
  tags: string[] | null
  contentStyle: string | null
  createdAt: number
  updatedAt: number
}

function rowToData(row: AccountRow): AccountData {
  return {
    id: row.id,
    platform: row.platform,
    accountName: row.accountName,
    avatarUrl: row.avatarUrl,
    cookie: row.cookieEncrypted ? decrypt(row.cookieEncrypted) : null,
    status: row.status as 'active' | 'inactive',
    tags: row.tags ? JSON.parse(row.tags) : null,
    contentStyle: row.contentStyle,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  }
}

export function getAllAccounts(): AccountData[] {
  const db = getDb()
  const rows = db.select().from(accounts).orderBy(desc(accounts.createdAt)).all() as AccountRow[]
  return rows.map(rowToData)
}

export function getAccountById(id: string): AccountData | null {
  const db = getDb()
  const row = db.select().from(accounts).where(eq(accounts.id, id)).get() as AccountRow | undefined
  return row ? rowToData(row) : null
}

export function insertAccount(data: Omit<AccountData, 'createdAt' | 'updatedAt'>): AccountData {
  const db = getDb()
  const now = Date.now()
  const cookieEncrypted = data.cookie ? encrypt(data.cookie) : null
  const id = data.id
  db.insert(accounts).values({
    id,
    platform: data.platform,
    accountName: data.accountName,
    avatarUrl: data.avatarUrl,
    cookieEncrypted,
    status: data.status,
    createdAt: now,
    updatedAt: now,
  }).run()
  return {
    ...data,
    createdAt: now,
    updatedAt: now,
  }
}

export function updateAccount(id: string, updates: Partial<AccountData>): boolean {
  const db = getDb()
  const data: Record<string, unknown> = { updatedAt: Date.now() }
  if (updates.platform !== undefined) data.platform = updates.platform
  if (updates.accountName !== undefined) data.account_name = updates.accountName
  if (updates.avatarUrl !== undefined) data.avatar_url = updates.avatarUrl
  if (updates.cookie !== undefined) data.cookie_encrypted = updates.cookie ? encrypt(updates.cookie) : null
  if (updates.status !== undefined) data.status = updates.status
  if (updates.tags !== undefined) data.tags = JSON.stringify(updates.tags)
  if (updates.contentStyle !== undefined) data.content_style = updates.contentStyle
  const result = db.update(accounts).set(data).where(eq(accounts.id, id)).run()
  return result.changes > 0
}

export function deleteAccount(id: string): boolean {
  const db = getDb()
  const result = db.delete(accounts).where(eq(accounts.id, id)).run()
  return result.changes > 0
}
