import { eq, desc, and } from 'drizzle-orm'
import { getDb } from '../init'
import { videoTasks } from '../schema'

export interface VideoTaskData {
  id: string
  recordingId: string
  fileId: string | null
  historyId: string | null
  targetId: string | null
  mode: 'data_only' | 'video_full'
  status: 'pending' | 'processing' | 'done' | 'failed'
  progress: number
  errorMessage: string | null
  reviewId: string | null
  startedAt: number | null
  completedAt: number | null
  createdAt: number
  updatedAt: number
}

export type CreateVideoTaskInput = Omit<VideoTaskData, 'id' | 'createdAt' | 'updatedAt' | 'startedAt' | 'completedAt' | 'progress' | 'errorMessage' | 'reviewId'>

export function insertTask(input: CreateVideoTaskInput): VideoTaskData {
  const db = getDb()
  const now = Date.now()
  const task: VideoTaskData = {
    ...input,
    id: `vt_${now}_${Math.random().toString(36).slice(2, 8)}`,
    progress: 0,
    errorMessage: null,
    reviewId: null,
    startedAt: null,
    completedAt: null,
    createdAt: now,
    updatedAt: now,
  }
  db.insert(videoTasks).values(task).run()
  return task
}

export function getTaskById(id: string): VideoTaskData | null {
  const db = getDb()
  const row = db.select().from(videoTasks).where(eq(videoTasks.id, id)).get() as any
  return row ?? null
}

export function getTasksByRecordingId(recordingId: string): VideoTaskData[] {
  const db = getDb()
  return db.select().from(videoTasks).where(eq(videoTasks.recordingId, recordingId)).orderBy(desc(videoTasks.createdAt)).all() as any[]
}

export function getTasksByHistoryId(historyId: string): VideoTaskData[] {
  const db = getDb()
  return db.select().from(videoTasks).where(eq(videoTasks.historyId, historyId)).orderBy(desc(videoTasks.createdAt)).all() as any[]
}

export function getTasksByFileId(fileId: string): VideoTaskData[] {
  const db = getDb()
  return db.select().from(videoTasks).where(eq(videoTasks.fileId, fileId)).orderBy(desc(videoTasks.createdAt)).all() as any[]
}

export function getAllTasks(limit = 50): VideoTaskData[] {
  const db = getDb()
  return db.select().from(videoTasks).orderBy(desc(videoTasks.createdAt)).limit(limit).all() as any[]
}

export function getPendingTasks(): VideoTaskData[] {
  const db = getDb()
  return db.select().from(videoTasks).where(
    and(eq(videoTasks.status, 'pending'), eq(videoTasks.mode, 'video_full')),
  ).orderBy(videoTasks.createdAt).all() as any[]
}

export function updateTaskStatus(id: string, updates: Partial<Pick<VideoTaskData, 'status' | 'progress' | 'errorMessage' | 'reviewId' | 'startedAt' | 'completedAt'>>): boolean {
  const db = getDb()
  const data: Record<string, unknown> = { updatedAt: Date.now() }
  if (updates.status !== undefined) data.status = updates.status
  if (updates.progress !== undefined) data.progress = updates.progress
  if (updates.errorMessage !== undefined) data.errorMessage = updates.errorMessage
  if (updates.reviewId !== undefined) data.reviewId = updates.reviewId
  if (updates.startedAt !== undefined) data.startedAt = updates.startedAt
  if (updates.completedAt !== undefined) data.completedAt = updates.completedAt
  const result = db.update(videoTasks).set(data).where(eq(videoTasks.id, id)).run()
  return result.changes > 0
}

export function deleteTask(id: string): boolean {
  const db = getDb()
  const result = db.delete(videoTasks).where(eq(videoTasks.id, id)).run()
  return result.changes > 0
}
