import { shell } from 'electron'
import * as fs from 'node:fs'
import * as path from 'node:path'
import { createLogger } from '#/logger'
import windowManager from '#/windowManager'
import { IPC_CHANNELS } from 'shared/ipcChannels'
import { recordingDao } from '#/database'
import { ffmpegService, detectActualFormat } from '#/services/FFmpegService'
import { RecordingSession } from './RecordingSession'

const logger = createLogger('RecordingManager')

const DEFAULT_CONFIG: RecordingConfig = {
  outputDir: '',
  autoRecord: false,
  segmentDuration: 3600,
  maxRetentionDays: 30,
  format: 'mp4',
  quality: 'best',
}

export class RecordingManager {
  private sessions: Map<string, RecordingSession> = new Map()
  private files: RecordingFile[] = []
  private config: RecordingConfig = { ...DEFAULT_CONFIG }
  private broadcastInterval: ReturnType<typeof setInterval> | null = null
  private dbReady = false
  private dataDir = ''
  private initialized = false

  /**
   * 初始化录制管理器，设置数据存储路径。
   * 需在 app ready 后调用，传入 app.getPath('userData').
   */
  init(userDataPath: string): void {
    this.dataDir = path.join(userDataPath, 'recording')
    fs.mkdirSync(this.dataDir, { recursive: true })

    // 默认录制输出目录：userData/Videos
    const defaultOutputDir = path.join(userDataPath, 'Videos')
    fs.mkdirSync(defaultOutputDir, { recursive: true })

    this.config = {
      ...DEFAULT_CONFIG,
      outputDir: defaultOutputDir,
    }

    this.loadPersistedData()
    this.loadConfig()
    this.initialized = true
  }

  /** Call this after initDatabase() to sync in-memory files to DB */
  onDatabaseReady(): void {
    this.dbReady = true
    // Persist any files that were loaded from disk before DB was ready
    try {
      for (const file of this.files) {
        this.saveToDatabase(file)
      }
      logger.info(`延迟写入数据库完成: ${this.files.length} 个文件`)
    } catch (err) {
      logger.warn('延迟写入数据库失败', err)
    }
  }

  private loadPersistedData(): void {
    if (!this.dataDir) return

    // DB may not be available yet — only load from JSON/disk at startup
    // DB data will be loaded later when recordingDao is imported

    // 1. Try loading from JSON fallback
    try {
      const dataFilePath = path.join(this.dataDir, 'recording-data.json')
      if (fs.existsSync(dataFilePath)) {
        const raw = JSON.parse(fs.readFileSync(dataFilePath, 'utf-8'))
        if (Array.isArray(raw.files)) {
          this.files = raw.files
          logger.info(`从 JSON 加载录制数据: ${this.files.length} 个文件记录`)
        }
      }
    } catch (err) {
      logger.warn('加载录制数据失败', err)
    }

    // 2. Always scan output directory for orphaned files on disk
    this.scanOutputDirectory()
  }

  /**
   * Load files from DB after database is initialized.
   * Called externally after initDatabase().
   */
  loadFromDatabase(): void {
    try {
      const dbFiles = recordingDao.getAllFiles()
      if (dbFiles.length > 0) {
        this.files = dbFiles.map(f => ({
          id: f.id,
          fileName: path.basename(f.filePath),
          filePath: f.filePath,
          platform: f.platform as MonitorPlatform,
          hostName: f.hostName || '',
          startTime: f.startTime || f.createdAt,
          endTime: f.endTime || f.createdAt,
          duration: f.durationSeconds || 0,
          fileSize: f.fileSize,
          format: f.fileFormat,
          resolution: f.resolution || undefined,
        }))
        logger.info(`从数据库加载录制文件: ${this.files.length} 个`)
      }
    } catch (err) {
      logger.warn('从数据库加载录制文件失败', err)
    }
  }

  /**
   * Scan the output directory for video files that exist on disk
   * but are not registered in this.files. Import them automatically.
   */
  scanOutputDirectory(): number {
    const outputDir = this.config.outputDir
    if (!outputDir || !fs.existsSync(outputDir)) {
      logger.info(`输出目录不存在，跳过扫描: ${outputDir}`)
      return 0
    }

    const knownPaths = new Set(this.files.map(f => f.filePath.replace(/\\/g, '/')))
    let foundCount = 0
    let importedCount = 0

    // Walk directory: {outputDir}/{platform}/{hostName}/*.ext
    try {
      const platformDirs = fs.readdirSync(outputDir, { withFileTypes: true })
      for (const platformDir of platformDirs) {
        if (!platformDir.isDirectory()) continue
        const platform = platformDir.name as MonitorPlatform
        const hostDirPath = path.join(outputDir, platformDir.name)

        const hostDirs = fs.readdirSync(hostDirPath, { withFileTypes: true })
        for (const hostDir of hostDirs) {
          if (!hostDir.isDirectory()) continue
          const hostName = hostDir.name
          const fileDirPath = path.join(hostDirPath, hostDir.name)

          const files = fs.readdirSync(fileDirPath, { withFileTypes: true })
          for (const file of files) {
            if (!file.isFile()) continue
            const ext = path.extname(file.name).toLowerCase()
            if (!['.mp4', '.flv', '.ts', '.mkv', '.avi', '.mov'].includes(ext)) continue

            const filePath = path.join(fileDirPath, file.name)
            const normalizedPath = filePath.replace(/\\/g, '/')

            if (knownPaths.has(normalizedPath)) continue

            // Orphaned file found — import it
            try {
              const stat = fs.statSync(filePath)
              const fileBaseName = path.basename(filePath, ext)
              let fileStartTime = stat.birthtimeMs || stat.mtimeMs || Date.now()
              const tsMatch = fileBaseName.match(/(\d{4}-\d{2}-\d{2}_\d{2}-\d{2}-\d{2})/)
              if (tsMatch) {
                fileStartTime = new Date(tsMatch[1].replace(/-/g, '/')).getTime()
              }

              // For FLV files, fire background conversion to MP4 (don't block scan)
              let finalPath = filePath
              let finalFormat = detectActualFormat(filePath, ext.slice(1))
              const actualIsFlv = finalFormat === 'flv'
              if (actualIsFlv) {
                ffmpegService.convertToMp4(filePath).then(mp4Path => {
                  if (mp4Path !== filePath) {
                    // Update in-memory file record and database
                    const idx = this.files.findIndex(f => f.filePath === filePath)
                    if (idx !== -1) {
                      this.files[idx].filePath = mp4Path
                      this.files[idx].fileName = path.basename(mp4Path)
                      this.files[idx].format = 'mp4'
                      const mp4Stat = fs.statSync(mp4Path)
                      this.files[idx].fileSize = mp4Stat.size
                      logger.info(`FLV→MP4 转换完成: ${path.basename(mp4Path)}`)
                    }
                    try { fs.unlinkSync(filePath) } catch {}
                  }
                }).catch(err => logger.warn(`FLV→MP4 背景转换失败: ${filePath}`, err))
              }

              const fileId = `orphan_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`

              const recordingFile: RecordingFile = {
                id: fileId,
                fileName: path.basename(finalPath),
                filePath: finalPath,
                platform,
                hostName,
                startTime: fileStartTime,
                endTime: fileStartTime + Math.round((stat.mtimeMs - fileStartTime) || 0),
                duration: Math.round(((stat.mtimeMs - fileStartTime) || 0) / 1000),
                fileSize: stat.size,
                format: finalFormat,
                resolution: undefined,
              }

              this.files.unshift(recordingFile)
              this.saveToDatabase(recordingFile)
              importedCount++
              logger.info(`导入孤立文件: ${hostName}/${path.basename(finalPath)}`)
            } catch (fileErr) {
              logger.warn(`扫描文件失败: ${filePath}`, fileErr)
            }
            foundCount++
          }
        }
      }
    } catch (err) {
      logger.warn('扫描输出目录失败', err)
    }

    if (importedCount > 0) {
      logger.info(`文件系统扫描完成: 发现 ${foundCount} 个视频文件，导入 ${importedCount} 个新文件`)
    }

    return importedCount
  }

  private saveToJsonFile(): void {
    if (!this.dataDir) return
    try {
      const dataFilePath = path.join(this.dataDir, 'recording-data.json')
      fs.writeFileSync(dataFilePath, JSON.stringify({ files: this.files }, null, 2))
    } catch (err) {
      logger.warn('保存录制数据到 JSON 文件失败', err)
    }
  }

  private saveToDatabase(file: RecordingFile): void {
    if (!this.dbReady) {
      // DB not initialized yet — will be synced later by onDatabaseReady()
      return
    }
    try {
      recordingDao.insertFile({
        id: file.id,
        recordingId: `${file.platform}_${file.startTime}`,
        hostName: file.hostName || '',
        platform: file.platform,
        startTime: file.startTime,
        endTime: file.endTime,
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
    if (!this.dataDir) return
    try {
      const configPath = path.join(this.dataDir, 'recording-config.json')
      if (fs.existsSync(configPath)) {
        const data = JSON.parse(fs.readFileSync(configPath, 'utf-8'))
        this.config = { ...this.config, ...data }
      }
    } catch (err) {
      logger.warn('加载录制配置失败，使用默认配置', err)
    }
  }

  private saveConfig(): void {
    if (!this.dataDir) return
    try {
      const configPath = path.join(this.dataDir, 'recording-config.json')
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

    const session = new RecordingSession(targetId, streamUrl, hostName, platform, this.config.format)
    const success = await session.start(this.config.outputDir)

    if (success) {
      this.sessions.set(targetId, session)
      this.ensureBroadcastInterval()
      this.broadcastTasks()
    }

    return success
  }

  async stopRecording(targetId: string): Promise<void> {
    const session = this.sessions.get(targetId)
    if (!session) return

    const task = session.taskInfo
    session.stop()

    if (task.outputPath && fs.existsSync(task.outputPath)) {
      let finalPath = task.outputPath
      let finalFormat = detectActualFormat(task.outputPath, session.format)
      const stat = fs.statSync(task.outputPath)

      // Auto-convert FLV to MP4 (HTML5 <video> doesn't support FLV)
      if (finalFormat === 'flv' || path.extname(task.outputPath).toLowerCase() === '.flv') {
        try {
          const mp4Path = await ffmpegService.convertToMp4(task.outputPath)
          if (mp4Path !== task.outputPath) {
            finalPath = mp4Path
            finalFormat = 'mp4'
            // Delete the original FLV file after successful conversion
            try { fs.unlinkSync(task.outputPath) } catch {}
          }
        } catch (err) {
          logger.error(`FLV→MP4 转换失败: ${path.basename(task.outputPath)}`, err)
          // Fall back to original FLV file
        }
      }

      const finalStat = fs.statSync(finalPath)
      const file: RecordingFile = {
        id: `${targetId}_${Date.now()}`,
        fileName: path.basename(finalPath),
        filePath: finalPath,
        platform: task.platform,
        hostName: task.hostName,
        startTime: task.startTime,
        endTime: Date.now(),
        duration: task.duration,
        fileSize: finalStat.size,
        format: finalFormat,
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
