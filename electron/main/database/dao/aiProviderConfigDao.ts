import { eq } from 'drizzle-orm'
import { getDb } from '../init'
import { aiProviderConfigs } from '../schema'

export interface AIProviderConfigRow {
  id: string
  type: string
  provider: string
  model: string
  apiKeyEncrypted: string
  baseUrl: string | null
  systemPrompt: string | null
  isDefault: number
  createdAt: number
  updatedAt: number
}

export interface AIProviderConfigData {
  id: string
  type: 'chat' | 'autoReply'
  provider: string
  model: string
  apiKeyEncrypted: string
  baseUrl: string | null
  systemPrompt: string | null
  isDefault: boolean
  createdAt: number
  updatedAt: number
}

function rowToData(row: AIProviderConfigRow): AIProviderConfigData {
  return {
    id: row.id,
    type: row.type as 'chat' | 'autoReply',
    provider: row.provider,
    model: row.model,
    apiKeyEncrypted: row.apiKeyEncrypted,
    baseUrl: row.baseUrl,
    systemPrompt: row.systemPrompt,
    isDefault: row.isDefault === 1,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  }
}

export function getAllConfigs(): AIProviderConfigData[] {
  const db = getDb()
  const rows = db.select().from(aiProviderConfigs).all() as AIProviderConfigRow[]
  return rows.map(rowToData)
}

export function getConfigByType(type: string): AIProviderConfigData | null {
  const db = getDb()
  const row = db.select().from(aiProviderConfigs).where(eq(aiProviderConfigs.type, type)).get() as AIProviderConfigRow | undefined
  return row ? rowToData(row) : null
}

export function upsertConfig(data: Omit<AIProviderConfigData, 'id' | 'createdAt' | 'updatedAt'>): AIProviderConfigData {
  const db = getDb()
  const now = Date.now()
  const existing = getConfigByType(data.type)

  if (existing) {
    db.update(aiProviderConfigs)
      .set({
        provider: data.provider,
        model: data.model,
        apiKeyEncrypted: data.apiKeyEncrypted,
        baseUrl: data.baseUrl,
        systemPrompt: data.systemPrompt,
        isDefault: data.isDefault ? 1 : 0,
        updatedAt: now,
      })
      .where(eq(aiProviderConfigs.type, data.type))
      .run()
    return {
      ...existing,
      ...data,
      updatedAt: now,
    }
  }

  const id = crypto.randomUUID()
  db.insert(aiProviderConfigs).values({
    id,
    type: data.type,
    provider: data.provider,
    model: data.model,
    apiKeyEncrypted: data.apiKeyEncrypted,
    baseUrl: data.baseUrl,
    systemPrompt: data.systemPrompt,
    isDefault: data.isDefault ? 1 : 0,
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

export function deleteConfig(id: string): boolean {
  const db = getDb()
  const result = db.delete(aiProviderConfigs).where(eq(aiProviderConfigs.id, id)).run()
  return result.changes > 0
}
