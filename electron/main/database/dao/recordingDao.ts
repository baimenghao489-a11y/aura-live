import { eq, desc } from 'drizzle-orm'
import { getDb } from '../init'
import { recordings, recordingFiles } from '../schema'

export interface RecordingRow {
  id: string
  targetId: string
  historyId: string | null
  hostName: string
  platform: string
  streamUrl: string
  status: string
  startedAt: number
  stoppedAt: number | null
  durationSeconds: number | null
  errorMessage: string | null
  createdAt: number
}

export interface RecordingFileRow {
  id: string
  recordingId: string
  hostName: string
  platform: string
  startTime: number
  endTime: number
  filePath: string
  fileSize: number
  fileFormat: string
  durationSeconds: number | null
  resolution: string | null
  ossBucket: string | null
  ossKey: string | null
  ossUrl: string | null
  ossStatus: string
  ossUploadedAt: number | null
  createdAt: number
}

export interface RecordingData {
  id: string
  targetId: string
  historyId: string | null
  hostName: string
  platform: string
  streamUrl: string
  status: 'recording' | 'stopped' | 'error'
  startedAt: number
  stoppedAt: number | null
  durationSeconds: number | null
  errorMessage: string | null
  createdAt: number
}

export interface RecordingFileData {
  id: string
  recordingId: string
  hostName: string
  platform: string
  startTime: number
  endTime: number
  filePath: string
  fileSize: number
  fileFormat: string
  durationSeconds: number | null
  resolution: string | null
  ossBucket: string | null
  ossKey: string | null
  ossUrl: string | null
  ossStatus: 'local' | 'uploaded' | 'failed'
  ossUploadedAt: number | null
  createdAt: number
}

function rowToRecordingData(row: RecordingRow): RecordingData {
  return {
    id: row.id,
    targetId: row.targetId,
    historyId: row.historyId,
    hostName: row.hostName,
    platform: row.platform,
    streamUrl: row.streamUrl,
    status: row.status as 'recording' | 'stopped' | 'error',
    startedAt: row.startedAt,
    stoppedAt: row.stoppedAt,
    durationSeconds: row.durationSeconds,
    errorMessage: row.errorMessage,
    createdAt: row.createdAt,
  }
}

function rowToRecordingFileData(row: RecordingFileRow): RecordingFileData {
  return {
    id: row.id,
    recordingId: row.recordingId,
    hostName: row.hostName,
    platform: row.platform,
    startTime: row.startTime,
    endTime: row.endTime,
    filePath: row.filePath,
    fileSize: row.fileSize,
    fileFormat: row.fileFormat,
    durationSeconds: row.durationSeconds,
    resolution: row.resolution,
    ossBucket: row.ossBucket,
    ossKey: row.ossKey,
    ossUrl: row.ossUrl,
    ossStatus: row.ossStatus as 'local' | 'uploaded' | 'failed',
    ossUploadedAt: row.ossUploadedAt,
    createdAt: row.createdAt,
  }
}

export function getAllRecordings(): RecordingData[] {
  const db = getDb()
  const rows = db.select().from(recordings).orderBy(desc(recordings.startedAt)).all() as RecordingRow[]
  return rows.map(rowToRecordingData)
}

export function getRecordingsByTarget(targetId: string): RecordingData[] {
  const db = getDb()
  const rows = db
    .select()
    .from(recordings)
    .where(eq(recordings.targetId, targetId))
    .orderBy(desc(recordings.startedAt))
    .all() as RecordingRow[]
  return rows.map(rowToRecordingData)
}

export function insertRecording(data: Omit<RecordingData, 'createdAt'>): RecordingData {
  const db = getDb()
  const now = Date.now()
  db.insert(recordings).values({
    id: data.id,
    targetId: data.targetId,
    historyId: data.historyId,
    hostName: data.hostName,
    platform: data.platform,
    streamUrl: data.streamUrl,
    status: data.status,
    startedAt: data.startedAt,
    stoppedAt: data.stoppedAt,
    durationSeconds: data.durationSeconds,
    errorMessage: data.errorMessage,
    createdAt: now,
  }).run()
  return {
    ...data,
    createdAt: now,
  }
}

export function updateRecording(id: string, updates: Partial<RecordingData>): boolean {
  const db = getDb()
  const data: Record<string, unknown> = {}
  if (updates.targetId !== undefined) data.target_id = updates.targetId
  if (updates.historyId !== undefined) data.history_id = updates.historyId
  if (updates.hostName !== undefined) data.host_name = updates.hostName
  if (updates.platform !== undefined) data.platform = updates.platform
  if (updates.streamUrl !== undefined) data.stream_url = updates.streamUrl
  if (updates.status !== undefined) data.status = updates.status
  if (updates.startedAt !== undefined) data.started_at = updates.startedAt
  if (updates.stoppedAt !== undefined) data.stopped_at = updates.stoppedAt
  if (updates.durationSeconds !== undefined) data.duration_seconds = updates.durationSeconds
  if (updates.errorMessage !== undefined) data.error_message = updates.errorMessage
  const result = db.update(recordings).set(data).where(eq(recordings.id, id)).run()
  return result.changes > 0
}

export function deleteRecording(id: string): boolean {
  const db = getDb()
  const result = db.delete(recordings).where(eq(recordings.id, id)).run()
  return result.changes > 0
}

export function getAllFiles(): RecordingFileData[] {
  const db = getDb()
  const rows = db.select().from(recordingFiles).orderBy(desc(recordingFiles.createdAt)).all() as RecordingFileRow[]
  return rows.map(rowToRecordingFileData)
}

export function getFilesByRecording(recordingId: string): RecordingFileData[] {
  const db = getDb()
  const rows = db
    .select()
    .from(recordingFiles)
    .where(eq(recordingFiles.recordingId, recordingId))
    .orderBy(desc(recordingFiles.createdAt))
    .all() as RecordingFileRow[]
  return rows.map(rowToRecordingFileData)
}

export function insertFile(data: Omit<RecordingFileData, 'createdAt'>): RecordingFileData {
  const db = getDb()
  const now = Date.now()
  db.insert(recordingFiles).values({
    id: data.id,
    recordingId: data.recordingId,
    hostName: data.hostName,
    platform: data.platform,
    startTime: data.startTime,
    endTime: data.endTime,
    filePath: data.filePath,
    fileSize: data.fileSize,
    fileFormat: data.fileFormat,
    durationSeconds: data.durationSeconds,
    resolution: data.resolution,
    ossBucket: data.ossBucket,
    ossKey: data.ossKey,
    ossUrl: data.ossUrl,
    ossStatus: data.ossStatus,
    ossUploadedAt: data.ossUploadedAt,
    createdAt: now,
  }).run()
  return {
    ...data,
    createdAt: now,
  }
}

export function deleteFile(id: string): boolean {
  const db = getDb()
  const result = db.delete(recordingFiles).where(eq(recordingFiles.id, id)).run()
  return result.changes > 0
}

export function deleteFilesByRecording(recordingId: string): number {
  const db = getDb()
  const files = getFilesByRecording(recordingId)
  for (const file of files) {
    db.delete(recordingFiles).where(eq(recordingFiles.id, file.id)).run()
  }
  return files.length
}
