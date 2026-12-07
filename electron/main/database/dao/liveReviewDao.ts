import { eq, desc } from 'drizzle-orm'
import { getDb } from '../init'
import { liveReviews } from '../schema'
import type { LiveReviewRow } from './types'

export interface LiveReviewData {
  id: string
  historyId: string
  targetId: string
  accountId: string | null
  summaryJson: string
  overview: string
  highlights: string
  highlightMoments: string
  improvements: string
  suggestions: string
  metricsTable: string
  notes: string | null
  tags: string | null
  notifyChannels: string | null
  promptTokens: number | null
  completionTokens: number | null
  totalTokens: number | null
  modelUsed: string | null
  createdAt: number
  updatedAt: number
}

export function insertLiveReview(review: Omit<LiveReviewData, 'createdAt' | 'updatedAt'>): LiveReviewData {
  const db = getDb()
  const now = Date.now()
  db.insert(liveReviews).values({
    ...review,
    createdAt: now,
    updatedAt: now,
  }).run()
  return { ...review, createdAt: now, updatedAt: now }
}

export function getReviewByHistoryId(historyId: string): LiveReviewData | null {
  const db = getDb()
  const row = db.select().from(liveReviews).where(eq(liveReviews.historyId, historyId)).get() as LiveReviewRow | undefined
  return row ?? null
}

export function getReviewById(id: string): LiveReviewData | null {
  const db = getDb()
  const row = db.select().from(liveReviews).where(eq(liveReviews.id, id)).get() as LiveReviewRow | undefined
  return row ?? null
}

export function getReviewsByTargetId(targetId: string): LiveReviewData[] {
  const db = getDb()
  const rows = db.select().from(liveReviews).where(eq(liveReviews.targetId, targetId)).orderBy(desc(liveReviews.createdAt)).all() as LiveReviewRow[]
  return rows
}

export function updateReview(id: string, updates: Partial<LiveReviewData>): boolean {
  const db = getDb()
  const data: Record<string, unknown> = { updatedAt: Date.now() }
  if (updates.notes !== undefined) data.notes = updates.notes
  if (updates.tags !== undefined) data.tags = updates.tags
  if (updates.notifyChannels !== undefined) data.notifyChannels = updates.notifyChannels
  const result = db.update(liveReviews).set(data).where(eq(liveReviews.id, id)).run()
  return result.changes > 0
}

export function deleteReview(id: string): boolean {
  const db = getDb()
  const result = db.delete(liveReviews).where(eq(liveReviews.id, id)).run()
  return result.changes > 0
}
