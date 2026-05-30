import { spawn } from 'node:child_process'
import * as path from 'node:path'
import * as fs from 'node:fs'
import { createLogger } from '#/logger'

const logger = createLogger('FFmpegService')

export interface FrameExtractResult {
  filePath: string
  timestampMs: number
}

export class FFmpegService {
  async extractAudio(videoPath: string, outputDir: string): Promise<string> {
    const baseName = path.basename(videoPath, path.extname(videoPath))
    const outputPath = path.join(outputDir, `${baseName}_audio.wav`)

    if (fs.existsSync(outputPath)) {
      logger.debug(`音频文件已存在: ${outputPath}`)
      return outputPath
    }

    fs.mkdirSync(outputDir, { recursive: true })

    await this.runFFmpeg([
      '-i', videoPath,
      '-vn',
      '-acodec', 'pcm_s16le',
      '-ar', '16000',
      '-ac', '1',
      outputPath,
    ])

    logger.info(`音频提取完成: ${outputPath}`)
    return outputPath
  }

  async extractFrames(videoPath: string, outputDir: string, intervalMs = 3000): Promise<FrameExtractResult[]> {
    const baseName = path.basename(videoPath, path.extname(videoPath))
    const frameDir = path.join(outputDir, `${baseName}_frames`)
    fs.mkdirSync(frameDir, { recursive: true })

    const durationMs = await this.getDuration(videoPath)
    const framePaths: FrameExtractResult[] = []

    for (let ts = 0; ts < durationMs; ts += intervalMs) {
      const outputPath = path.join(frameDir, `frame_${ts}_ms.jpg`)
      if (!fs.existsSync(outputPath)) {
        await this.runFFmpeg([
          '-i', videoPath,
          '-ss', String(ts / 1000),
          '-vframes', '1',
          '-q:v', '2',
          outputPath,
        ])
      }
      framePaths.push({ filePath: outputPath, timestampMs: ts })
    }

    logger.info(`关键帧提取完成: ${framePaths.length} 帧`)
    return framePaths
  }

  async cutClip(videoPath: string, outputDir: string, startMs: number, durationMs: number, clipName: string): Promise<string> {
    const outputPath = path.join(outputDir, `${clipName}.mp4`)
    fs.mkdirSync(outputDir, { recursive: true })

    if (fs.existsSync(outputPath)) {
      return outputPath
    }

    await this.runFFmpeg([
      '-i', videoPath,
      '-ss', String(startMs / 1000),
      '-t', String(durationMs / 1000),
      '-c:v', 'libx264',
      '-c:a', 'aac',
      '-y',
      outputPath,
    ])

    logger.info(`视频片段裁剪完成: ${outputPath}`)
    return outputPath
  }

  async getDuration(videoPath: string): Promise<number> {
    try {
      const output = await this.runFFprobe([
        '-v', 'error',
        '-show_entries', 'format=duration',
        '-of', 'csv=p=0',
        videoPath,
      ])
      const seconds = Number.parseFloat(output.trim())
      return Math.round(seconds * 1000)
    } catch (err) {
      logger.warn(`获取视频时长失败，默认 0:`, err)
      return 0
    }
  }

  private runFFmpeg(args: string[]): Promise<string> {
    return new Promise((resolve, reject) => {
      const proc = spawn('ffmpeg', args, { stdio: ['ignore', 'pipe', 'pipe'] })
      let stderr = ''

      proc.stdout.on('data', () => {})
      proc.stderr.on('data', (data: Buffer) => {
        stderr += data.toString()
      })

      proc.on('close', (code) => {
        if (code === 0) resolve(stderr)
        else reject(new Error(`FFmpeg 退出码 ${code}: ${stderr.slice(-500)}`))
      })

      proc.on('error', (err) => {
        reject(new Error(`FFmpeg 启动失败: ${err.message}. 请确保已安装 FFmpeg 并添加到系统 PATH`))
      })
    })
  }

  private runFFprobe(args: string[]): Promise<string> {
    return new Promise((resolve, reject) => {
      const proc = spawn('ffprobe', args, { stdio: ['ignore', 'pipe', 'pipe'] })
      let stdout = ''
      let stderr = ''

      proc.stdout.on('data', (data: Buffer) => { stdout += data.toString() })
      proc.stderr.on('data', (data: Buffer) => { stderr += data.toString() })

      proc.on('close', (code) => {
        if (code === 0) resolve(stdout)
        else reject(new Error(`FFprobe 退出码 ${code}: ${stderr.slice(-200)}`))
      })

      proc.on('error', (err) => {
        reject(new Error(`FFprobe 启动失败: ${err.message}`))
      })
    })
  }
}

export const ffmpegService = new FFmpegService()
