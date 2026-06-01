import { app } from 'electron'
import { spawn } from 'node:child_process'
import * as path from 'node:path'
import * as fs from 'node:fs'
import { createLogger } from '#/logger'
import { IPC_CHANNELS } from 'shared/ipcChannels'
import { typedIpcMainHandle } from '#/utils'
import windowManager from '#/windowManager'

const logger = createLogger('FFmpegIPC')

const FFMPEG_DIR = path.join(app.getPath('userData'), 'ffmpeg')
const FFMPEG_EXE = path.join(FFMPEG_DIR, 'ffmpeg.exe')
const FFPROBE_EXE = path.join(FFMPEG_DIR, 'ffprobe.exe')

function getBundledZipPath(): string | null {
  const candidates: string[] = []

  if (app.isPackaged) {
    candidates.push(path.join(process.resourcesPath, 'resources', 'ffmpeg', 'ffmpeg-release-essentials.zip'))
    candidates.push(path.join(process.resourcesPath, 'resources', 'ffmpeg', 'ffmpeg-release-essentials.7z'))
  } else {
    candidates.push(path.join(app.getAppPath(), 'resources', 'ffmpeg', 'ffmpeg-release-essentials.zip'))
    candidates.push(path.join(app.getAppPath(), 'resources', 'ffmpeg', 'ffmpeg-release-essentials.7z'))
  }

  for (const p of candidates) {
    if (fs.existsSync(p)) return p
  }
  return null
}

function getFfmpegPath(): string {
  if (fs.existsSync(FFMPEG_EXE)) return FFMPEG_EXE
  return 'ffmpeg'
}

function checkFfmpegAvailable(): Promise<{ installed: boolean; version: string | null; path: string }> {
  return new Promise(resolve => {
    const ffmpegPath = getFfmpegPath()
    const proc = spawn(ffmpegPath, ['-version'], { stdio: ['ignore', 'pipe', 'pipe'] })
    let stdout = ''

    proc.stdout.on('data', (data: Buffer) => { stdout += data.toString() })
    proc.stderr.on('data', () => {})

    proc.on('close', (code) => {
      if (code === 0) {
        const versionMatch = stdout.match(/ffmpeg version ([\d.]+)/)
        resolve({ installed: true, version: versionMatch ? versionMatch[1] : '未知', path: ffmpegPath })
      } else {
        resolve({ installed: false, version: null, path: '' })
      }
    })

    proc.on('error', () => {
      resolve({ installed: false, version: null, path: '' })
    })
  })
}

function extractZip(zipPath: string, destDir: string): Promise<void> {
  return new Promise((resolve, reject) => {
    const proc = spawn('powershell.exe', [
      '-NoProfile',
      '-Command',
      `Expand-Archive -Path '${zipPath.replace(/'/g, "''")}' -DestinationPath '${destDir.replace(/'/g, "''")}' -Force`,
    ], { stdio: 'pipe' })
    let stderr = ''

    proc.stderr?.on('data', (data: Buffer) => { stderr += data.toString() })

    proc.on('close', (code) => {
      if (code === 0) resolve()
      else reject(new Error(`解压失败 (退出码 ${code}): ${stderr.slice(-200)}`))
    })

    proc.on('error', (err) => {
      reject(new Error(`解压进程启动失败: ${err.message}`))
    })
  })
}

export function registerFFmpegIPC(): void {
  typedIpcMainHandle(
    IPC_CHANNELS.ffmpeg.checkStatus,
    async () => {
      return checkFfmpegAvailable()
    },
  )

  typedIpcMainHandle(
    IPC_CHANNELS.ffmpeg.downloadAndInstall,
    async () => {
      const tempDir = path.join(app.getPath('temp'), 'oba-ffmpeg-download')

      try {
        const bundledZip = getBundledZipPath()

        if (bundledZip) {
          logger.info(`发现项目捆绑的 FFmpeg 安装包: ${bundledZip}`)
          windowManager.send(IPC_CHANNELS.ffmpeg.downloadProgress, { percent: 50, status: 'extracting' })
          await installFromZip(bundledZip, tempDir)
          windowManager.send(IPC_CHANNELS.ffmpeg.downloadProgress, { percent: 100, status: 'done' })
          return { success: true }
        }

        fs.mkdirSync(tempDir, { recursive: true })

        const downloadUrls = [
          'https://www.gyan.dev/ffmpeg/builds/ffmpeg-release-essentials.zip',
          'https://ghproxy.net/https://www.gyan.dev/ffmpeg/builds/ffmpeg-release-essentials.zip',
          'https://mirror.ghproxy.com/https://www.gyan.dev/ffmpeg/builds/ffmpeg-release-essentials.zip',
          'https://github.com/BtbN/FFmpeg-Builds/releases/download/latest/ffmpeg-master-latest-win64-gpl.zip',
          'https://ghproxy.net/https://github.com/BtbN/FFmpeg-Builds/releases/download/latest/ffmpeg-master-latest-win64-gpl.zip',
          'https://mirror.ghproxy.com/https://github.com/BtbN/FFmpeg-Builds/releases/download/latest/ffmpeg-master-latest-win64-gpl.zip',
          'https://gh.api.99988866.xyz/https://github.com/BtbN/FFmpeg-Builds/releases/download/latest/ffmpeg-master-latest-win64-gpl.zip',
        ]

        const zipPath = path.join(tempDir, 'ffmpeg-release-essentials.zip')
        let buffer: Buffer | null = null
        let lastError: string = ''

        for (const url of downloadUrls) {
          try {
            logger.info(`尝试下载 FFmpeg: ${url}`)
            const resp = await fetch(url, { signal: AbortSignal.timeout(120000) })
            if (!resp.ok) {
              logger.warn(`下载地址不可用 (${resp.status}): ${url}`)
              continue
            }

            const totalBytes = Number.parseInt(resp.headers.get('Content-Length') ?? '0', 10)
            const reader = resp.body?.getReader()
            if (!reader) continue

            const chunks: Uint8Array[] = []
            let downloadedBytes = 0

            while (true) {
              const { done, value } = await reader.read()
              if (done) break
              chunks.push(value)
              downloadedBytes += value.length
              if (totalBytes > 0) {
                const percent = Math.round((downloadedBytes / totalBytes) * 100)
                windowManager.send(IPC_CHANNELS.ffmpeg.downloadProgress, { percent, status: 'downloading' })
              }
            }

            buffer = Buffer.concat(chunks)
            logger.info(`FFmpeg 下载完成 (${url}): ${(buffer.length / 1024 / 1024).toFixed(1)}MB`)
            break
          } catch (err) {
            lastError = err instanceof Error ? err.message : String(err)
            logger.warn(`下载失败，尝试下一个源: ${lastError}`)
          }
        }

        if (!buffer) {
          throw new Error(`所有下载源均失败，最后错误: ${lastError}`)
        }

        fs.writeFileSync(zipPath, buffer)
        windowManager.send(IPC_CHANNELS.ffmpeg.downloadProgress, { percent: 100, status: 'extracting' })

        await installFromZip(zipPath, tempDir)

        windowManager.send(IPC_CHANNELS.ffmpeg.downloadProgress, { percent: 100, status: 'done' })
        return { success: true }
      } catch (err) {
        try { fs.rmSync(tempDir, { recursive: true, force: true }) } catch {}
        const msg = err instanceof Error ? err.message : String(err)
        logger.error(`FFmpeg 安装失败: ${msg}`, err)
        windowManager.send(IPC_CHANNELS.ffmpeg.downloadProgress, { percent: 0, status: 'failed', error: msg })
        return { success: false, error: msg }
      }
    },
  )
}

async function installFromZip(zipPath: string, tempDir: string): Promise<void> {
  const extractDir = path.join(tempDir, 'extracted')
  fs.mkdirSync(extractDir, { recursive: true })

  const is7z = zipPath.endsWith('.7z')

  if (is7z) {
    await new Promise<void>((resolve, reject) => {
      const proc = spawn('powershell.exe', [
        '-NoProfile',
        '-Command',
        `if (Get-Command 7z -ErrorAction SilentlyContinue) { 7z x '${zipPath.replace(/'/g, "''")}' -o'${extractDir.replace(/'/g, "''")}' -y } else { Add-Type -AssemblyName System.IO.Compression.FileSystem; Write-Error '7z not installed' }`,
      ], { stdio: 'pipe' })
      let stderr = ''
      proc.stderr?.on('data', (d: Buffer) => { stderr += d.toString() })
      proc.on('close', (code) => {
        if (code === 0) resolve()
        else reject(new Error(`解压 7z 失败 (退出码 ${code}): ${stderr.slice(-200)}`))
      })
      proc.on('error', (err) => reject(new Error(`解压进程启动失败: ${err.message}`)))
    })
  } else {
    await extractZip(zipPath, extractDir)
  }

  const entries = fs.readdirSync(extractDir, { withFileTypes: true })
  const topDir = entries.find(e => e.isDirectory())
  let binDir = extractDir
  if (topDir) {
    const candidate = path.join(extractDir, topDir.name, 'bin')
    binDir = fs.existsSync(candidate) ? candidate : path.join(extractDir, topDir.name)
  }

  fs.mkdirSync(FFMPEG_DIR, { recursive: true })

  const exeSource = path.join(binDir, 'ffmpeg.exe')
  const probeSource = path.join(binDir, 'ffprobe.exe')

  if (fs.existsSync(exeSource)) fs.copyFileSync(exeSource, FFMPEG_EXE)
  if (fs.existsSync(probeSource)) fs.copyFileSync(probeSource, FFPROBE_EXE)

  if (!fs.existsSync(FFMPEG_EXE)) {
    throw new Error('安装包中未找到 ffmpeg.exe')
  }

  fs.rmSync(tempDir, { recursive: true, force: true })
  process.env.PATH = `${FFMPEG_DIR}${path.delimiter}${process.env.PATH}`
  logger.info('FFmpeg 安装完成')
}
