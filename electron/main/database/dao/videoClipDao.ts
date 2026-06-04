import { eq, desc } from 'drizzle-orm'
import { getDb } from '../init'
import { videoClips } from '../schema'

export interface VideoClipData {
  id: string
  recordingFileId: string
  historyId: string | null
  startMs: number
  endMs: number
  durationMs: number
  videoPath: string
  coverPath: string | null
  heatScore: number
  highlightType: string | null
  aiTitle: string | null
  aiDescription: string | null
  aiTags: string | null
  status: 'generated' | 'exported' | 'published'
  createdAt: number
  updatedAt: number
}

export type CreateVideoClipInput = Omit<VideoClipData, 'id' | 'createdAt' | 'updatedAt'>

export function insertClip(input: CreateVideoClipInput): VideoClipData {
  const db = getDb()
  const now = Date.now()
  const clip: VideoClipData = {
    ...input,
    id: `clip_${now}_${Math.random().toString(36).slice(2, 8)}`,
    createdAt: now,
    updatedAt: now,
  }
  db.insert(videoClips).values(clip).run()
  return clip
}

export function getClipById(id: string): VideoClipData | null {
  const db = getDb()
  const row = db.select().from(videoClips).where(eq(videoClips.id, id)).get() as any
  return row ?? null
}

export function getClipsByRecordingFileId(recordingFileId: string): VideoClipData[] {
  const db = getDb()
  return db.select().from(videoClips)
    .where(eq(videoClips.recordingFileId, recordingFileId))
    .orderBy(desc(videoClips.heatScore))
    .all() as any[]
}

export function getClipsByHistoryId(historyId: string): VideoClipData[] {
  const db = getDb()
  return db.select().from(videoClips)
    .where(eq(videoClips.historyId, historyId))
    .orderBy(desc(videoClips.heatScore))
    .all() as any[]
}

export function getAllClips(limit = 100): VideoClipData[] {
  const db = getDb()
  return db.select().from(videoClips)
    .orderBy(desc(videoClips.createdAt))
    .limit(limit)
    .all() as any[]
}

export function updateClip(id: string, updates: Partial<Pick<VideoClipData, 'aiTitle' | 'aiDescription' | 'aiTags' | 'coverPath' | 'status'>>): boolean {
  const db = getDb()
  const result = db.update(videoClips)
    .set({ ...updates, updatedAt: Date.now() })
    .where(eq(videoClips.id, id))
    .run()
  return result.changes > 0
}

export function deleteClip(id: string): boolean {
  const db = getDb()
  const result = db.delete(videoClips).where(eq(videoClips.id, id)).run()
  return result.changes > 0
}
