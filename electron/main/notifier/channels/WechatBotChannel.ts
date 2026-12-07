import { BaseChannel } from './BaseChannel'
import type { NotifyPayload } from './BaseChannel'
import { formatMarkdown } from '../formatters/MessageFormatter'

export class WechatBotChannel extends BaseChannel {
  readonly channelType = 'wechat_bot'

  async send(payload: NotifyPayload): Promise<{ success: boolean; channelId: string; channelName: string; error?: string }> {
    try {
      const webhookUrl = this.config.webhookUrl
      if (!webhookUrl) {
        return this.fail('未配置 Webhook URL')
      }

      const content = formatMarkdown(payload)
      const body: Record<string, unknown> = {
        msgtype: 'markdown',
        markdown: { content },
      }

      if (this.config.mentionAll === 'true') {
        ;(body.markdown as Record<string, unknown>).mentioned_list = ['@all']
      }

      const resp = await fetch(webhookUrl, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      })

      const data = await resp.json() as { errcode: number; errmsg?: string }

      if (data.errcode !== 0) {
        return this.fail(data.errmsg || '发送失败')
      }

      return this.success()
    } catch (error) {
      return this.fail(error instanceof Error ? error.message : '未知错误')
    }
  }
}
