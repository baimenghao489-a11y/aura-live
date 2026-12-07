import * as fs from 'node:fs'
import * as path from 'node:path'
import { createLogger } from '#/logger'

const logger = createLogger('RecordingSession')

export class RecordingSession {
  private abortController: AbortController | null = null
  private writeStream: fs.WriteStream | null = null
  private startTime: number = 0
  private duration: number = 0
  private fileSize: number = 0
  private outputPath: string = ''
  private timer: ReturnType<typeof setInterval> | null = null
  private targetId: string
  private streamUrl: string
  private hostName: string
  private platform: MonitorPlatform
  private recordingFormat: string
  private stopped = false
  private hlsPollTimer: ReturnType<typeof setTimeout> | null = null

  constructor(targetId: string, streamUrl: string, hostName: string, platform: MonitorPlatform, format: string = 'mp4') {
    this.targetId = targetId
    this.streamUrl = streamUrl
    this.hostName = hostName
    this.platform = platform
    this.recordingFormat = format
  }

  get isRecording(): boolean {
    return this.writeStream !== null && !this.stopped
  }

  get taskInfo(): RecordingTask {
    return {
      id: this.targetId,
      targetId: this.targetId,
      platform: this.platform,
      hostName: this.hostName,
      status: this.isRecording ? 'recording' : this.stopped ? 'stopped' : 'error',
      startTime: this.startTime,
      duration: this.duration,
      fileSize: this.fileSize,
      outputPath: this.outputPath,
      streamUrl: this.streamUrl,
    }
  }

  get format(): string {
    // HLS must use TS container
    if (this.streamUrl.includes('.m3u8')) return 'ts'
    // HTTP-FLV streams contain FLV data regardless of configured format
    // Common patterns: .flv extension, /flv/ in path, or "flv" query param
    const urlLower = this.streamUrl.toLowerCase()
    if (urlLower.includes('.flv') || urlLower.includes('/flv/') || urlLower.includes('format=flv')) return 'flv'
    // Use the configured format (from RecordingConfig), default to mp4
    return this.recordingFormat || 'mp4'
  }

  async start(outputDir: string): Promise<boolean> {
    if (this.writeStream) return false

    this.startTime = Date.now()
    this.stopped = false
    this.abortController = new AbortController()

    const dateStr = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19)
    const safeName = this.hostName.replace(/[<>:"/\\|?*]/g, '_')
    const fullDir = path.join(outputDir, this.platform, safeName)
    fs.mkdirSync(fullDir, { recursive: true })

    const ext = this.format
    this.outputPath = path.join(fullDir, `${dateStr}_${safeName}.${ext}`)

    try {
      this.writeStream = fs.createWriteStream(this.outputPath)

      if (this.streamUrl.includes('.m3u8')) {
        this.downloadHls(this.streamUrl)
      } else {
        this.downloadDirect(this.streamUrl)
      }

      this.timer = setInterval(() => {
        this.duration = Math.floor((Date.now() - this.startTime) / 1000)
        this.updateFileSize()
      }, 5000)

      logger.info(`录制已启动: ${this.hostName} (${path.basename(this.outputPath)})`)
      return true
    } catch (err) {
      logger.error(`录制启动失败:`, err)
      this.cleanup()
      return false
    }
  }

  private async downloadDirect(url: string): Promise<void> {
    try {
      const response = await fetch(url, {
        headers: {
          'User-Agent':
            'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/116.0.0.0 Safari/537.36',
          Referer: 'https://live.douyin.com/',
        },
        signal: this.abortController!.signal,
      })

      if (!response.ok) {
        throw new Error(`HTTP ${response.status}: ${response.statusText}`)
      }

      if (!response.body) {
        throw new Error('响应体为空')
      }

      const reader = response.body.getReader()
      while (!this.stopped) {
        const { done, value } = await reader.read()
        if (done) break
        this.writeStream?.write(value)
      }
    } catch (err: any) {
      if (err.name !== 'AbortError' && !this.stopped) {
        logger.error(`流下载中断: ${err.message}`)
      }
    }
  }

  private downloadHls(playlistUrl: string): void {
    const baseUrl = playlistUrl.substring(0, playlistUrl.lastIndexOf('/') + 1)
    const downloaded = new Set<string>()

    const poll = async () => {
      if (this.stopped) return

      try {
        const resp = await fetch(playlistUrl, {
          headers: {
            'User-Agent':
              'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/116.0.0.0 Safari/537.36',
            Referer: 'https://live.douyin.com/',
          },
          signal: this.abortController!.signal,
        })
        const text = await resp.text()
        const segments = this.parseHlsPlaylist(text, baseUrl)

        for (const seg of segments) {
          if (downloaded.has(seg)) continue
          downloaded.add(seg)

          try {
            const segResp = await fetch(seg, {
              headers: {
                'User-Agent':
                  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/116.0.0.0 Safari/537.36',
                Referer: 'https://live.douyin.com/',
              },
              signal: this.abortController!.signal,
            })
            const buffer = Buffer.from(await segResp.arrayBuffer())
            this.writeStream?.write(buffer)
          } catch (err: any) {
            if (err.name !== 'AbortError') {
              logger.warn(`HLS 分片下载失败: ${seg}`)
            }
          }
        }
      } catch (err: any) {
        if (err.name !== 'AbortError' && !this.stopped) {
          logger.warn(`HLS 播放列表请求失败: ${err.message}`)
        }
      }

      if (!this.stopped) {
        this.hlsPollTimer = setTimeout(poll, 3000)
      }
    }

    poll()
  }

  private parseHlsPlaylist(content: string, baseUrl: string): string[] {
    const segments: string[] = []
    const lines = content.split('\n')
    for (const line of lines) {
      const trimmed = line.trim()
      if (!trimmed || trimmed.startsWith('#')) continue
      const url = trimmed.startsWith('http') ? trimmed : baseUrl + trimmed
      segments.push(url)
    }
    return segments
  }

  stop(): void {
    if (this.stopped) return
    this.stopped = true
    logger.info(`停止录制: ${this.hostName}`)
    this.abortController?.abort()
    this.cleanup()
  }

  private cleanup(): void {
    if (this.hlsPollTimer) {
      clearTimeout(this.hlsPollTimer)
      this.hlsPollTimer = null
    }
    if (this.timer) {
      clearInterval(this.timer)
      this.timer = null
    }
    if (this.writeStream) {
      this.writeStream.end()
      this.writeStream = null
    }
    this.abortController = null
  }

  private updateFileSize(): void {
    try {
      const stat = fs.statSync(this.outputPath)
      this.fileSize = stat.size
    } catch {}
  }
}
