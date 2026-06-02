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

      const prefixMap: Record<string, string> = {
        live_start: '🔴 开播',
        live_end: '⏹ 下播',
        live_review: '📊 回顾',
        content_monitor: '📢 内容',
      }
      const prefix = prefixMap[payload.type || 'live_review'] || '📊 回顾'
      const title = `${prefix} · ${payload.hostName}`

      let body: string
      if (payload.type === 'live_start') {
        body = `📺 ${payload.overview || ''}\n🕐 开播：${payload.date}`
      } else if (payload.type === 'live_end') {
        body = `⏱ 时长：${payload.duration || '-'}　💰 ${payload.gmv || '-'}　📦 ${payload.orders || '-'}`
      } else {
        body = `💰GMV:${payload.gmv} 📊UV:${payload.uvValue} 📦订单:${payload.orders}`
      }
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
