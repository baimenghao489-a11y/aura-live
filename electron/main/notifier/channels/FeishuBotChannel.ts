import { BaseChannel } from './BaseChannel'
import type { NotifyPayload } from './BaseChannel'
import { formatCard } from '../formatters/MessageFormatter'

export class FeishuBotChannel extends BaseChannel {
  readonly channelType = 'feishu_bot'

  async send(payload: NotifyPayload): Promise<{ success: boolean; channelId: string; channelName: string; error?: string }> {
    try {
      const webhookUrl = this.config.webhookUrl
      if (!webhookUrl) {
        return this.fail('未配置 Webhook URL')
      }

      const card = formatCard(payload)

      const resp = await fetch(webhookUrl, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(card),
      })

      const data = await resp.json() as { code?: number; msg?: string; StatusCode?: number; StatusMessage?: string }

      const code = data.code ?? data.StatusCode
      if (code !== 0) {
        return this.fail(data.msg || data.StatusMessage || '发送失败')
      }

      return this.success()
    } catch (error) {
      return this.fail(error instanceof Error ? error.message : '未知错误')
    }
  }
}
