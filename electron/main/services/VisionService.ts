import * as fs from 'node:fs'
import * as path from 'node:path'
import { createLogger } from '#/logger'

const logger = createLogger('VisionService')

export interface FrameAnalysis {
  timestampMs: number
  sceneType: string
  composition: string
  cameraMovement: string
  emotion: string
  onScreenText: string
  description: string
  products: string[]
  actions: string[]
}

export interface VisionConfig {
  apiKey: string
  baseURL: string
  model: string
}

export class VisionService {
  private config: VisionConfig

  constructor(config: VisionConfig) {
    this.config = config
  }

  async analyzeFrames(frames: { filePath: string; timestampMs: number }[]): Promise<FrameAnalysis[]> {
    const results: FrameAnalysis[] = []

    for (const frame of frames) {
      // 单帧串行处理，避免并发触发API限流
      const result = await this.analyzeSingleFrameWithRetry(frame, 1)
      results.push(result)
    }

    logger.info(`视觉分析完成: ${results.length}/${frames.length} 帧`)
    return results
  }

  /**
   * 单帧分析 + 自动重试
   */
  private async analyzeSingleFrameWithRetry(
    frame: { filePath: string; timestampMs: number },
    retries: number,
  ): Promise<FrameAnalysis> {
    for (let attempt = 0; attempt <= retries; attempt++) {
      try {
        return await this.analyzeSingleFrame(frame)
      } catch (err) {
        logger.warn(`帧分析失败 [${frame.timestampMs}ms] (尝试 ${attempt + 1}/${retries + 1}): ${err}`)
        if (attempt < retries) {
          // 等待1s后重试
          await new Promise(r => setTimeout(r, 1000))
        }
      }
    }
    // 所有重试失败，返回空结果
    return {
      timestampMs: frame.timestampMs,
      sceneType: '',
      composition: '',
      cameraMovement: '',
      emotion: '',
      onScreenText: '',
      description: '',
      products: [],
      actions: [],
    }
  }

  private async analyzeSingleFrame(frame: { filePath: string; timestampMs: number }): Promise<FrameAnalysis> {
    const imageBase64 = fs.readFileSync(frame.filePath).toString('base64')
    const imageUrl = `data:image/jpeg;base64,${imageBase64}`

    const prompt = `你是一个专业的直播画面分析师。分析这张直播间截图，用中文回答以下问题（保持简洁）：

1. 这是什么场景类型？（如：产品展示、主播说话、互动环节、展示价格、背景空镜等）
2. 画面构图如何？（如：居中特写、三分法、俯拍、手持等）
3. 镜头运动？（如：固定、推近、拉远、平移等）
4. 画面中人物的情绪状态？（如：兴奋、平静、急切、微笑、严肃等）
5. 画面中出现的文字内容？
6. 简要描述画面内容（20字以内）
7. 画面中出现的商品有哪些？
8. 画面中人物的动作是什么？（如：手持产品、指点屏幕、比手势等）

请按以下JSON格式输出，不要输出其他内容：
{"sceneType":"...","composition":"...","cameraMovement":"...","emotion":"...","onScreenText":"...","description":"...","products":["..."],"actions":["..."]}`

    const baseURL = this.config.baseURL.replace(/\/+$/, '')
    const apiUrl = `${baseURL}/chat/completions`

    logger.debug(`视觉分析请求: POST ${apiUrl} model=${this.config.model} 帧=${frame.timestampMs}ms`)

    try {
      const controller = new AbortController()
      const timeoutId = setTimeout(() => controller.abort(), 120000)

      const response = await fetch(apiUrl, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${this.config.apiKey}`,
        },
        body: JSON.stringify({
          model: this.config.model,
          messages: [
            {
              role: 'user',
              content: [
                { type: 'text', text: prompt },
                { type: 'image_url', image_url: { url: imageUrl } },
              ],
            },
          ],
          max_tokens: 300,
          temperature: 0.1,
        }),
        signal: controller.signal,
      })

      clearTimeout(timeoutId)

      if (!response.ok) {
        const errBody = await response.text().catch(() => '')
        throw new Error(`HTTP ${response.status}: ${response.statusText}${errBody ? ` - ${errBody.slice(0, 200)}` : ''}`)
      }

      const data = await response.json() as any
      const content = data.choices?.[0]?.message?.content || ''

      try {
        const parsed = JSON.parse(content.replace(/```json\n?/g, '').replace(/```\n?/g, '').trim())
        return {
          timestampMs: frame.timestampMs,
          sceneType: parsed.sceneType || '',
          composition: parsed.composition || '',
          cameraMovement: parsed.cameraMovement || '',
          emotion: parsed.emotion || '',
          onScreenText: parsed.onScreenText || '',
          description: parsed.description || '',
          products: Array.isArray(parsed.products) ? parsed.products : [],
          actions: Array.isArray(parsed.actions) ? parsed.actions : [],
        }
      } catch {
        return {
          timestampMs: frame.timestampMs,
          sceneType: '解析失败',
          composition: '',
          cameraMovement: '',
          emotion: '',
          onScreenText: '',
          description: content.slice(0, 100),
          products: [],
          actions: [],
        }
      }
    } catch (err) {
      throw new Error(`视觉API调用失败: ${err instanceof Error ? err.message : String(err)}`)
    }
  }
}
