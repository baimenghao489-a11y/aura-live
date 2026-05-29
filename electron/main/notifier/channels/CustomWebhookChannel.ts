import { BaseChannel } from './BaseChannel'
import type { NotifyPayload } from './BaseChannel'

export class CustomWebhookChannel extends BaseChannel {
  readonly channelType = 'custom_webhook'

  async send(payload: NotifyPayload): Promise<{ success: boolean; channelId: string; channelName: string; error?: string }> {
    try {
      const url = this.config.url
      if (!url) {
        return this.fail('未配置 Webhook URL')
      }

      const method = this.config.method || 'POST'
      const headers: Record<string, string> = { 'Content-Type': 'application/json' }
      if (this.config.headers) {
        try {
          Object.assign(headers, JSON.parse(this.config.headers))
        } catch {}
      }

      let body: string
      if (this.config.template) {
        body = this.renderTemplate(this.config.template, payload)
      } else {
        body = JSON.stringify(payload)
      }

      const resp = await fetch(url, { method, headers, body })

      if (!resp.ok) {
        return this.fail(`HTTP ${resp.status}: ${resp.statusText}`)
      }

      return this.success()
    } catch (error) {
      return this.fail(error instanceof Error ? error.message : '未知错误')
    }
  }

  private renderTemplate(template: string, payload: NotifyPayload): string {
    return template
      .replace(/\{\{hostName\}\}/g, payload.hostName)
      .replace(/\{\{date\}\}/g, payload.date)
      .replace(/\{\{duration\}\}/g, payload.duration)
      .replace(/\{\{overview\}\}/g, payload.overview)
      .replace(/\{\{gmv\}\}/g, payload.gmv)
      .replace(/\{\{uvValue\}\}/g, payload.uvValue)
      .replace(/\{\{orders\}\}/g, payload.orders)
      .replace(/\{\{viewers\}\}/g, payload.viewers)
      .replace(/\{\{suggestion\}\}/g, payload.suggestion)
      .replace(/\{\{platform\}\}/g, payload.platform)
  }
}
