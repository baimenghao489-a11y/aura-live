import { BaseChannel } from './BaseChannel'
import type { NotifyPayload } from './BaseChannel'

export class BarkChannel extends BaseChannel {
  readonly channelType = 'bark'

  async send(payload: NotifyPayload): Promise<{ success: boolean; channelId: string; channelName: string; error?: string }> {
    try {
      const serverUrl = this.config.serverUrl || 'https://api.day.app'
      const key = this.config.key
      if (!key) {
        return this.fail('未配置 Bark Key')
      }

      const title = `📊 直播回顾 · ${payload.hostName}`
      const body = `💰GMV:${payload.gmv} 📊UV:${payload.uvValue} 📦订单:${payload.orders}`
      const params = new URLSearchParams({
        url: payload.detailUrl || 'https://www.baidu.com',
        group: 'OBA直播回顾',
        icon: 'https://img.icons8.com/color/48/000000/live-broadcast.png',
      })

      const pushUrl = `${serverUrl}/${key}/${encodeURIComponent(title)}/${encodeURIComponent(body)}?${params.toString()}`

      const resp = await fetch(pushUrl, { method: 'GET' })
      const data = await resp.json() as { code: number; message: string }

      if (data.code !== 200) {
        return this.fail(data.message || '发送失败')
      }

      return this.success()
    } catch (error) {
      return this.fail(error instanceof Error ? error.message : '未知错误')
    }
  }
}
