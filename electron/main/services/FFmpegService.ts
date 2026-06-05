import { spawn } from 'node:child_process'
import * as path from 'node:path'
import * as fs from 'node:fs'
import { app } from 'electron'
import { createLogger } from '#/logger'

const logger = createLogger('FFmpegService')

/**
 * 通过读取文件头部魔数检测实际视频格式
 * - FLV: 以 'FLV' (0x46 0x4C 0x56) 开头
 * - MP4: 在偏移 4 处包含 'ftyp' 盒子
 * - TS: 以 0x47 同步字节开头
 */
export function detectActualFormat(filePath: string, fallback: string): string {
  try {
    const fd = fs.openSync(filePath, 'r')
    const header = Buffer.alloc(12)
    fs.readSync(fd, header, 0, 12, 0)
    fs.closeSync(fd)

    if (header[0] === 0x46 && header[1] === 0x4C && header[2] === 0x56) return 'flv'
    if (header[4] === 0x66 && header[5] === 0x74 && header[6] === 0x79 && header[7] === 0x70) return 'mp4'
    if (header[0] === 0x47) return 'ts'
  } catch {}
  return fallback
}

const LOCAL_FFMPEG_DIR = path.join(app.getPath('userData'), 'ffmpeg')
const LOCAL_FFMPEG_EXE = path.join(LOCAL_FFMPEG_DIR, 'ffmpeg.exe')
const LOCAL_FFPROBE_EXE = path.join(LOCAL_FFMPEG_DIR, 'ffprobe.exe')

function getFfmpegCmd(): string {
  if (fs.existsSync(LOCAL_FFMPEG_EXE)) return LOCAL_FFMPEG_EXE
  return 'ffmpeg'
}

function getFfprobeCmd(): string {
  if (fs.existsSync(LOCAL_FFPROBE_EXE)) return LOCAL_FFPROBE_EXE
  return 'ffprobe'
}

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

    const fps = 1000 / intervalMs
    const patternPath = path.join(frameDir, `%04d.jpg`)

    await this.runFFmpeg([
      '-i', videoPath,
      '-vf', `fps=${fps},scale=1280:-2`,
      '-q:v', '2',
      patternPath,
    ])

    const framePaths: FrameExtractResult[] = []
    let index = 1
    while (true) {
      const candidate = path.join(frameDir, `${String(index).padStart(4, '0')}.jpg`)
      if (!fs.existsSync(candidate)) break
      const timestampMs = (index - 1) * intervalMs
      framePaths.push({ filePath: candidate, timestampMs })
      index++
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

  /**
   * Convert FLV to MP4 (fast container remux, no re-encode)
   */
  async convertToMp4(inputPath: string): Promise<string> {
    const ext = path.extname(inputPath).toLowerCase()
    const actualFormat = detectActualFormat(inputPath, ext.slice(1))

    // Already a real MP4 container — no conversion needed
    if (actualFormat === 'mp4') {
      return inputPath
    }

    // If file has .mp4 extension but is actually FLV, need to remux
    // Use a temp file first, then replace
    const isFakeMp4 = ext === '.mp4' && actualFormat === 'flv'
    if (isFakeMp4) {
      logger.info(`文件 ${path.basename(inputPath)} 扩展名为 .mp4 但实际是 FLV 格式，需要转容器`)
    }

    // Output path: for fake .mp4 files, write to temp then replace
    const tempOutputPath = isFakeMp4
      ? inputPath.replace(/\.mp4$/i, '_converted.mp4')
      : inputPath.replace(ext, '.mp4')
    const finalOutputPath = inputPath.replace(ext, '.mp4')

    if (fs.existsSync(finalOutputPath) && !isFakeMp4 && detectActualFormat(finalOutputPath, 'mp4') === 'mp4') {
      logger.debug(`MP4 文件已存在: ${finalOutputPath}`)
      return finalOutputPath
    }

    logger.info(`正在转换容器格式: ${path.basename(inputPath)} → mp4`)
    await this.runFFmpeg([
      '-i', inputPath,
      '-c', 'copy',          // Fast: copy streams without re-encoding
      '-movflags', '+faststart', // Optimize for web streaming (moov atom at front)
      '-y',
      tempOutputPath,
    ])

    // Verify the output file was created
    if (!fs.existsSync(tempOutputPath)) {
      throw new Error(`MP4 转换失败: 输出文件未创建`)
    }

    // For fake .mp4 files: delete original, rename temp to final
    if (isFakeMp4) {
      fs.unlinkSync(inputPath)
      fs.renameSync(tempOutputPath, finalOutputPath)
    }

    const inputSize = fs.statSync(inputPath).size
    const outputSize = fs.statSync(finalOutputPath).size
    logger.info(`容器转换完成: ${path.basename(inputPath)} (${(inputSize / 1024 / 1024).toFixed(1)}MB) → ${path.basename(finalOutputPath)} (${(outputSize / 1024 / 1024).toFixed(1)}MB)`)

    return finalOutputPath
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

  /**
   * 检测视频文件是否包含音频流
   */
  async hasAudioStream(videoPath: string): Promise<boolean> {
    try {
      const output = await this.runFFprobe([
        '-v', 'error',
        '-select_streams', 'a',
        '-show_entries', 'stream=codec_type',
        '-of', 'csv=p=0',
        videoPath,
      ])
      return output.trim().length > 0
    } catch {
      return false
    }
  }

  private runFFmpeg(args: string[]): Promise<string> {
    return new Promise((resolve, reject) => {
      const proc = spawn(getFfmpegCmd(), args, { stdio: ['ignore', 'pipe', 'pipe'] })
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
      const proc = spawn(getFfprobeCmd(), args, { stdio: ['ignore', 'pipe', 'pipe'] })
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
