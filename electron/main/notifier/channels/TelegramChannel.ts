import { BaseChannel } from './BaseChannel'
import type { NotifyPayload } from './BaseChannel'
import { formatMarkdown } from '../formatters/MessageFormatter'

export class TelegramChannel extends BaseChannel {
  readonly channelType = 'telegram_bot'

  async send(payload: NotifyPayload): Promise<{ success: boolean; channelId: string; channelName: string; error?: string }> {
    try {
      const botToken = this.config.botToken
      const chatId = this.config.chatId
      if (!botToken || !chatId) {
        return this.fail('未配置 Bot Token 或 Chat ID')
      }

      const content = formatMarkdown(payload)
      const apiUrl = `https://api.telegram.org/bot${botToken}/sendMessage`

      const resp = await fetch(apiUrl, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          chat_id: chatId,
          text: content,
          parse_mode: 'Markdown',
        }),
      })

      const data = await resp.json() as { ok: boolean; description?: string }

      if (!data.ok) {
        return this.fail(data.description || '发送失败')
      }

      return this.success()
    } catch (error) {
      return this.fail(error instanceof Error ? error.message : '未知错误')
    }
  }
}
