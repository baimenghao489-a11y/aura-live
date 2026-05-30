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

  constructor(config: WhisperConfig) {
    this.config = config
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
    const modelSize = this.config.localModelSize || 'small'

    logger.info(`本地 Whisper 转写开始: ${path.basename(audioPath)}, model=${modelSize}`)

    const scriptPath = path.join(process.cwd(), 'scripts', 'whisper_transcribe.py')
    const pythonCode = `
import sys
import json
try:
    from faster_whisper import WhisperModel
except ImportError:
    print(json.dumps({"error": "请安装 faster-whisper: pip install faster-whisper"}))
    sys.exit(1)

audio_path = sys.argv[1]
model_size = sys.argv[2] if len(sys.argv) > 2 else "small"

model = WhisperModel(model_size, device="cpu", compute_type="int8")
segments, info = model.transcribe(audio_path, language="zh", beam_size=5)

result = {"segments": [], "full_text": ""}
full_text_parts = []
for seg in segments:
    result["segments"].append({
        "start_ms": int(seg.start * 1000),
        "end_ms": int(seg.end * 1000),
        "text": seg.text.strip()
    })
    full_text_parts.append(seg.text.strip())

result["full_text"] = " ".join(full_text_parts)
result["duration_ms"] = int(info.duration * 1000) if info.duration else 0
print(json.dumps(result, ensure_ascii=False))
`

    const tmpScript = path.join(path.dirname(audioPath), '_whisper_tmp.py')
    fs.writeFileSync(tmpScript, pythonCode)

    try {
      const output = await this.runPython([tmpScript, audioPath, modelSize])
      const result = JSON.parse(output)

      if (result.error) {
        throw new Error(result.error)
      }

      logger.info(`本地 Whisper 转写完成: ${result.segments.length} 段`)
      return {
        fullText: result.full_text || '',
        segments: result.segments || [],
        durationMs: result.duration_ms || 0,
      }
    } finally {
      try { fs.unlinkSync(tmpScript) } catch {}
    }
  }

  private runPython(args: string[]): Promise<string> {
    return new Promise((resolve, reject) => {
      const proc = spawn('python3', args, { stdio: ['ignore', 'pipe', 'pipe'] })
      let stdout = ''
      let stderr = ''

      proc.stdout.on('data', (data: Buffer) => { stdout += data.toString() })
      proc.stderr.on('data', (data: Buffer) => { stderr += data.toString() })

      proc.on('close', (code) => {
        if (code === 0) resolve(stdout.trim())
        else reject(new Error(`Python 退出码 ${code}: ${stderr.slice(-300)}`))
      })

      proc.on('error', (err) => {
        reject(new Error(`Python 启动失败: ${err.message}. 请确保已安装 Python3`))
      })
    })
  }
}
