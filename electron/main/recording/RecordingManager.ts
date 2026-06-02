import { shell } from 'electron'
import * as fs from 'node:fs'
import * as path from 'node:path'
import { createLogger } from '#/logger'
import windowManager from '#/windowManager'
import { IPC_CHANNELS } from 'shared/ipcChannels'
import { recordingDao } from '#/database'
import { RecordingSession } from './RecordingSession'

const logger = createLogger('RecordingManager')

const DEFAULT_OUTPUT_DIR = path.join(process.cwd(), 'Videos')
const DEFAULT_CONFIG: RecordingConfig = {
  outputDir: DEFAULT_OUTPUT_DIR,
  autoRecord: false,
  segmentDuration: 3600,
  maxRetentionDays: 30,
  format: 'flv',
  quality: 'best',
}

export class RecordingManager {
  private sessions: Map<string, RecordingSession> = new Map()
  private files: RecordingFile[] = []
  private config: RecordingConfig = { ...DEFAULT_CONFIG }
  private broadcastInterval: ReturnType<typeof setInterval> | null = null

  constructor() {
    this.loadPersistedData()
    this.loadConfig()
  }

  private loadPersistedData(): void {
    try {
      const dbFiles = recordingDao.getAllFiles()
      if (dbFiles.length > 0) {
        this.files = dbFiles.map(f => ({
          id: f.id,
          fileName: path.basename(f.filePath),
          filePath: f.filePath,
          platform: f.recordingId.includes('_') ? f.recordingId.split('_')[0] as any : 'douyin',
          hostName: '',
          startTime: f.createdAt,
          endTime: f.createdAt + (f.durationSeconds || 0) * 1000,
          duration: f.durationSeconds || 0,
          fileSize: f.fileSize,
          format: f.fileFormat,
        }))
        logger.info(`从数据库加载录制文件: ${this.files.length} 个`)
        return
      }
    } catch (err) {
      logger.warn('从数据库加载录制文件失败，尝试 JSON 文件', err)
    }

    try {
      const dataFilePath = path.join(process.cwd(), 'recording-data.json')
      if (fs.existsSync(dataFilePath)) {
        const raw = JSON.parse(fs.readFileSync(dataFilePath, 'utf-8'))
        if (Array.isArray(raw.files)) this.files = raw.files
        logger.info(`从 JSON 加载录制数据: ${this.files.length} 个文件记录`)
      }
    } catch (err) {
      logger.warn('加载录制数据失败', err)
    }
  }

  private saveToJsonFile(): void {
    try {
      const dataFilePath = path.join(process.cwd(), 'recording-data.json')
      fs.writeFileSync(dataFilePath, JSON.stringify({ files: this.files }, null, 2))
    } catch (err) {
      logger.warn('保存录制数据到 JSON 文件失败', err)
    }
  }

  private saveToDatabase(file: RecordingFile): void {
    try {
      recordingDao.insertFile({
        id: file.id,
        recordingId: `${file.platform}_${file.startTime}`,
        filePath: file.filePath,
        fileSize: file.fileSize,
        fileFormat: file.format,
        durationSeconds: file.duration,
        resolution: null,
        ossBucket: null,
        ossKey: null,
        ossUrl: null,
        ossStatus: 'local',
        ossUploadedAt: null,
      })
    } catch (err) {
      logger.error('保存录制文件到数据库失败', err)
    }
  }

  private deleteFromDatabase(fileId: string): void {
    try {
      recordingDao.deleteFile(fileId)
    } catch (err) {
      logger.error('从数据库删除录制文件失败', err)
    }
  }

  private loadConfig(): void {
    try {
      const configPath = path.join(process.cwd(), 'recording-config.json')
      if (fs.existsSync(configPath)) {
        const data = JSON.parse(fs.readFileSync(configPath, 'utf-8'))
        this.config = { ...DEFAULT_CONFIG, ...data }
      }
    } catch (err) {
      logger.warn('加载录制配置失败，使用默认配置', err)
    }
  }

  private saveConfig(): void {
    try {
      const configPath = path.join(process.cwd(), 'recording-config.json')
      fs.writeFileSync(configPath, JSON.stringify(this.config, null, 2))
    } catch (err) {
      logger.error('保存录制配置失败', err)
    }
  }

  getConfig(): RecordingConfig {
    return { ...this.config }
  }

  updateConfig(updates: Partial<RecordingConfig>): void {
    this.config = { ...this.config, ...updates }
    this.saveConfig()
  }

  private broadcastTasks(): void {
    const tasks = this.getTasks()
    for (const task of tasks) {
      windowManager.send(IPC_CHANNELS.tasks.recording.taskStatus as any, task)
    }
  }

  private ensureBroadcastInterval(): void {
    if (this.broadcastInterval) return
    this.broadcastInterval = setInterval(() => {
      this.broadcastTasks()
    }, 5000)
  }

  private stopBroadcastInterval(): void {
    if (this.sessions.size === 0 && this.broadcastInterval) {
      clearInterval(this.broadcastInterval)
      this.broadcastInterval = null
    }
  }

  async startRecording(targetId: string, streamUrl: string, hostName: string, platform: MonitorPlatform): Promise<boolean> {
    const existing = this.sessions.get(targetId)
    if (existing?.isRecording) return false

    this.loadConfig()

    const session = new RecordingSession(targetId, streamUrl, hostName, platform)
    const success = await session.start(this.config.outputDir)

    if (success) {
      this.sessions.set(targetId, session)
      this.ensureBroadcastInterval()
      this.broadcastTasks()
    }

    return success
  }

  stopRecording(targetId: string): void {
    const session = this.sessions.get(targetId)
    if (!session) return

    const task = session.taskInfo
    session.stop()

    if (task.outputPath && fs.existsSync(task.outputPath)) {
      const stat = fs.statSync(task.outputPath)
      const file: RecordingFile = {
        id: `${targetId}_${Date.now()}`,
        fileName: path.basename(task.outputPath),
        filePath: task.outputPath,
        platform: task.platform,
        hostName: task.hostName,
        startTime: task.startTime,
        endTime: Date.now(),
        duration: task.duration,
        fileSize: stat.size,
        format: session.format,
      }
      this.files.unshift(file)
      this.saveToDatabase(file)
      this.trimFiles()
    }

    this.sessions.delete(targetId)
    this.broadcastTasks()
    this.stopBroadcastInterval()
  }

  getTasks(): RecordingTask[] {
    const tasks: RecordingTask[] = []
    for (const session of this.sessions.values()) {
      tasks.push(session.taskInfo)
    }
    return tasks
  }

  getFiles(): RecordingFile[] {
    return [...this.files]
  }

  deleteFile(fileId: string): void {
    const idx = this.files.findIndex(f => f.id === fileId)
    if (idx === -1) return

    const file = this.files[idx]
    if (fs.existsSync(file.filePath)) {
      try {
        fs.unlinkSync(file.filePath)
      } catch (err) {
        logger.warn(`删除文件失败: ${file.filePath}`, err)
      }
    } else {
      logger.warn(`文件已不存在，跳过: ${file.filePath}`)
    }
    this.files.splice(idx, 1)
    this.deleteFromDatabase(fileId)
    this.saveToJsonFile()
  }

  openFolder(): void {
    shell.openPath(this.config.outputDir)
  }

  private trimFiles(): void {
    if (this.files.length > 500) {
      this.files = this.files.slice(0, 500)
    }
    if (this.config.maxRetentionDays > 0) {
      const cutoff = Date.now() - this.config.maxRetentionDays * 86400000
      this.files = this.files.filter(f => f.startTime > cutoff)
    }
  }
}

export const recordingManager = new RecordingManager()
