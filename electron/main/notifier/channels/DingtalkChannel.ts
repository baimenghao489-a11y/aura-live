import { BaseChannel } from './BaseChannel'
import type { NotifyPayload } from './BaseChannel'
import { formatMarkdown } from '../formatters/MessageFormatter'
import crypto from 'node:crypto'

export class DingtalkChannel extends BaseChannel {
  readonly channelType = 'dingtalk_bot'

  async send(payload: NotifyPayload): Promise<{ success: boolean; channelId: string; channelName: string; error?: string }> {
    try {
      const webhookUrl = this.config.webhookUrl
      if (!webhookUrl) {
        return this.fail('未配置 Webhook URL')
      }

      let url = webhookUrl
      if (this.config.secret) {
        const timestamp = Date.now()
        const sign = this.generateSign(timestamp, this.config.secret)
        url = `${webhookUrl}&timestamp=${timestamp}&sign=${sign}`
      }

      const prefix = payload.type === 'content_monitor' ? '📢 内容监测' : '📊 直播回顾'
      const title = `${prefix} · ${payload.hostName}`
      const content = formatMarkdown(payload)
      const body = {
        msgtype: 'markdown',
        markdown: {
          title: title,
          text: content,
        },
      }

      const resp = await fetch(url, {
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

  private generateSign(timestamp: number, secret: string): string {
    const str = `${timestamp}\n${secret}`
    return crypto.createHmac('sha256', secret).update(str).digest('base64')
  }
}
