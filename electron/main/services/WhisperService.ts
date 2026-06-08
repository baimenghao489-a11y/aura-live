import { spawn } from 'node:child_process'
import * as fs from 'node:fs'
import * as path from 'node:path'
import { createLogger } from '#/logger'

const logger = createLogger('WhisperService')

export interface WhisperSegment {
  startMs: number
  endMs: number
  text: string
}

export interface WhisperResult {
  fullText: string
  segments: WhisperSegment[]
  durationMs: number
}

export interface WhisperConfig {
  mode: 'api' | 'local'
  apiKey?: string
  apiBaseURL?: string
  apiModel?: string
  localModelSize?: 'tiny' | 'base' | 'small' | 'medium' | 'large'
}

export class WhisperService {
  private config: WhisperConfig
  private onProgress?: (message: string, progress: number) => void

  constructor(config: WhisperConfig, onProgress?: (message: string, progress: number) => void) {
    this.config = config
    this.onProgress = onProgress
  }

  setOnProgress(callback: (message: string, progress: number) => void): void {
    this.onProgress = callback
  }

  private emitProgress(message: string, progress?: number): void {
    logger.info(`[Whisper] ${message}${progress !== undefined ? ` (${progress}%)` : ''}`)
    this.onProgress?.(message, progress ?? -1)
  }

  async transcribe(audioPath: string): Promise<WhisperResult> {
    if (this.config.mode === 'api') {
      return this.transcribeViaAPI(audioPath)
    }
    return this.transcribeViaLocal(audioPath)
  }

  private async transcribeViaAPI(audioPath: string): Promise<WhisperResult> {
    const fs = await import('node:fs')
    const { OpenAI } = await import('openai')

    const baseURL = this.config.apiBaseURL || 'https://api.openai.com/v1'
    const apiKey = this.config.apiKey || process.env.OPENAI_API_KEY || ''

    if (!apiKey) {
      throw new Error('Whisper API 模式需要提供 API Key')
    }

    const openai = new OpenAI({ apiKey, baseURL })
    const model = this.config.apiModel || 'whisper-1'

    logger.info(`Whisper API 转写开始: ${path.basename(audioPath)}, model=${model}`)

    const transcription = await openai.audio.transcriptions.create({
      file: fs.createReadStream(audioPath),
      model,
      response_format: 'verbose_json',
      timestamp_granularities: ['segment'],
      language: 'zh',
    })

    const segments: WhisperSegment[] = (transcription.segments || []).map((seg: any) => ({
      startMs: Math.round(seg.start * 1000),
      endMs: Math.round(seg.end * 1000),
      text: seg.text.trim(),
    }))

    logger.info(`Whisper API 转写完成: ${segments.length} 段`)

    return {
      fullText: transcription.text || '',
      segments,
      durationMs: segments.length > 0 ? segments[segments.length - 1].endMs : 0,
    }
  }

  private async transcribeViaLocal(audioPath: string): Promise<WhisperResult> {
    const modelSize = this.config.localModelSize || 'tiny'

    this.emitProgress(`正在加载 Whisper ${modelSize} 模型（首次运行需下载约 1.5GB）...`)

    // Get audio duration beforehand to estimate progress
    const audioDurationMs = await this.getAudioDuration(audioPath)
    const transcribeStartTime = Date.now()
    // Estimate: tiny model on CPU processes ~2x real-time
    // Base estimate on 2x real-time, minimum 30s for very short clips
    const estimatedTotalMs = Math.max(audioDurationMs * 2, 30000)

    const pythonCode = `
import io
import sys
sys.stdout = io.TextIOWrapper(sys.stdout.buffer, encoding='utf-8')
sys.stderr = io.TextIOWrapper(sys.stderr.buffer, encoding='utf-8')

import os
os.environ["HF_HUB_DISABLE_PROGRESS_BARS"] = "0"
os.environ["HF_ENDPOINT"] = "https://hf-mirror.com"
os.environ["HF_HUB_DISABLE_SYMLINKS_WARNING"] = "1"

import json
import logging
logging.getLogger("httpx").setLevel(logging.WARNING)
logging.getLogger("huggingface_hub").setLevel(logging.WARNING)
logging.basicConfig(level=logging.INFO, format='%(levelname)s:%(name)s:%(message)s')

# zhconv: pure-Python Traditional Chinese -> Simplified Chinese converter
try:
    import zhconv
    ZHCONV_AVAILABLE = True
except ImportError:
    ZHCONV_AVAILABLE = False

try:
    from faster_whisper import WhisperModel
except ImportError:
    print(json.dumps({"error": "请安装 faster-whisper: pip install faster-whisper"}))
    sys.exit(1)

from huggingface_hub import snapshot_download, constants
import warnings
warnings.filterwarnings("ignore", message=".*symlink.*", category=UserWarning)

audio_path = sys.argv[1]
model_size = sys.argv[2] if len(sys.argv) > 2 else "tiny"

model_id = f"Systran/faster-whisper-{model_size}"
local_dir = os.path.join(constants.HF_HUB_CACHE, f"models--{model_id.replace('/', '--')}")

if not os.path.exists(os.path.join(local_dir, "snapshots")):
    print(f"DOWNLOAD_PROGRESS:0:准备下载 Whisper {model_size} 模型...", file=sys.stderr, flush=True)
    snapshot_download(
        repo_id=model_id,
        local_files_only=False,
        resume_download=True,
        ignore_patterns=["*.ot", "*.md", "README*"],
    )
    print(f"DOWNLOAD_PROGRESS:100:模型下载完成", file=sys.stderr, flush=True)
else:
    print(f"DOWNLOAD_PROGRESS:100:模型已缓存", file=sys.stderr, flush=True)

model = WhisperModel(model_size, device="cpu", compute_type="int8")

import threading
import time

# Heartbeat thread: emit progress every 3s so Node.js knows we're alive
heartbeat_stop = threading.Event()
def heartbeat():
    dots = 0
    while not heartbeat_stop.is_set():
        print(f"HEARTBEAT:processing 正在语音转文字{'.' * dots}", file=sys.stderr, flush=True)
        dots = (dots + 1) % 4
        heartbeat_stop.wait(3)
t = threading.Thread(target=heartbeat, daemon=True)
t.start()

segments, info = model.transcribe(audio_path, language="zh", beam_size=5)

heartbeat_stop.set()
t.join(timeout=2)

result = {"segments": [], "full_text": ""}
full_text_parts = []
for seg in segments:
    raw_text = seg.text.strip()
    # Traditional Chinese -> Simplified Chinese
    if ZHCONV_AVAILABLE:
        clean_text = zhconv.convert(raw_text, 'zh-cn')
    else:
        clean_text = raw_text
    result["segments"].append({
        "start_ms": int(seg.start * 1000),
        "end_ms": int(seg.end * 1000),
        "text": clean_text
    })
    full_text_parts.append(clean_text)

result["full_text"] = " ".join(full_text_parts)
result["duration_ms"] = int(info.duration * 1000) if info.duration else 0
print(json.dumps(result, ensure_ascii=False))
`

    const tmpScript = path.join(path.dirname(audioPath), '_whisper_tmp.py')
    fs.writeFileSync(tmpScript, pythonCode)

    try {
      const output = await this.runPython([tmpScript, audioPath, modelSize], (line) => {
        const trimmed = line.trim()
        if (!trimmed) return

        if (trimmed.startsWith('HEARTBEAT:')) {
          // Calculate estimated progress based on elapsed time vs estimated total
          const elapsedMs = Date.now() - transcribeStartTime
          // Clamp progress between 0 and 95% (100% is reserved for completion)
          const estimatedPct = Math.min(Math.round((elapsedMs / estimatedTotalMs) * 95), 95)
          this.emitProgress('正在语音转文字...', estimatedPct)
          return
        }

        if (trimmed.startsWith('DOWNLOAD_PROGRESS:')) {
          const parts = trimmed.split(':')
          const pct = parseInt(parts[1], 10)
          const msg = parts.slice(2).join(':')
          const mappedPct = Math.round(pct * 0.8)
          this.emitProgress(msg, mappedPct)
          return
        }

        const progressMatch = trimmed.match(/(\d+)%\|/)
        if (progressMatch) {
          const pct = parseInt(progressMatch[1], 10)
          this.emitProgress('正在下载 Whisper 模型...', Math.round(pct * 0.8))
          return
        }

        const isNoise = trimmed.includes('httpx:HTTP Request:')
          || trimmed.includes('warnings.warn')
          || trimmed.includes('UserWarning')
          || trimmed.includes('symlinks')
          || trimmed.includes('To support symlinks')
          || trimmed.includes('activate Developer Mode')
          || trimmed.includes('cache-system uses symlinks')
          || trimmed.includes('This warning can be disabled')

        if (!isNoise) {
          logger.info(`[Whisper-Python] ${trimmed}`)
        }
      })
      const result = JSON.parse(output)

      if (result.error) {
        throw new Error(result.error)
      }

      logger.info(`本地 Whisper 转写完成: ${result.segments.length} 段`)
      return {
        fullText: result.full_text || '',
        segments: (result.segments || []).map((s: any) => ({
          startMs: s.start_ms ?? s.startMs ?? 0,
          endMs: s.end_ms ?? s.endMs ?? 0,
          text: s.text || '',
        })),
        durationMs: result.duration_ms || 0,
      }
    } finally {
      try { fs.unlinkSync(tmpScript) } catch {}
    }
  }

  /**
   * 使用 ffprobe 获取音频文件时长（毫秒）
   */
  private async getAudioDuration(audioPath: string): Promise<number> {
    return new Promise((resolve) => {
      const cmd = process.platform === 'win32' ? 'ffprobe' : 'ffprobe'
      const proc = spawn(cmd, [
        '-v', 'error',
        '-show_entries', 'format=duration',
        '-of', 'csv=p=0',
        audioPath,
      ], { stdio: ['ignore', 'pipe', 'pipe'] })

      let stdout = ''
      proc.stdout.on('data', (data: Buffer) => { stdout += data.toString() })
      proc.on('close', (code) => {
        if (code === 0) {
          const seconds = Number.parseFloat(stdout.trim())
          resolve(Number.isFinite(seconds) ? seconds * 1000 : 0)
        } else {
          resolve(0)
        }
      })
      proc.on('error', () => resolve(0))
    })
  }

  private runPython(args: string[], onStderr?: (line: string) => void, timeoutMs = 3600000): Promise<string> {
    return new Promise((resolve, reject) => {
      const pythonCommands = process.platform === 'win32'
        ? ['python', 'python3', 'py']
        : ['python3', 'python']

      let currentIndex = 0
      let fullStderr = ''

      const tryNext = () => {
        if (currentIndex >= pythonCommands.length) {
          reject(new Error(`Python 未找到。请确保已安装 Python，并已将 python 添加到系统 PATH。\n${fullStderr.slice(-500)}`))
          return
        }

        const cmd = pythonCommands[currentIndex]
        const proc = spawn(cmd, args, {
          stdio: ['ignore', 'pipe', 'pipe'],
          env: { ...process.env, PYTHONIOENCODING: 'utf-8' },
        })
        let stdout = ''
        let stderr = ''
        let stderrBuf = ''

        // Timeout: kill process if it runs too long
        const timeout = setTimeout(() => {
          proc.kill('SIGTERM')
          reject(new Error(`转录超时 (${timeoutMs / 60000}分钟)，请尝试更短的视频或更大的模型。`))
        }, timeoutMs)

        proc.stdout.on('data', (data: Buffer) => { stdout += data.toString('utf-8') })

        proc.stderr.on('data', (data: Buffer) => {
          const text = data.toString('utf-8')
          stderr += text
          stderrBuf += text
          const lines = stderrBuf.split('\n')
          stderrBuf = lines.pop() || ''
          for (const line of lines) {
            if (line.trim()) {
              onStderr?.(line)
            }
          }
        })

        proc.on('close', (code) => {
          clearTimeout(timeout)
          if (stderrBuf.trim()) {
            onStderr?.(stderrBuf.trim())
          }
          if (code === 0) {
            resolve(stdout.trim())
          } else {
            fullStderr += `[${cmd}] ${stderr.slice(-200)}\n`
            currentIndex++
            tryNext()
          }
        })

        proc.on('error', () => {
          currentIndex++
          tryNext()
        })
      }

      tryNext()
    })
  }
}
