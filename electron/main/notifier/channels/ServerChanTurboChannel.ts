import { BaseChannel } from './BaseChannel'
import type { NotifyPayload } from './BaseChannel'

export class ServerChanTurboChannel extends BaseChannel {
  readonly channelType = 'server_chan_turbo'

  async send(payload: NotifyPayload): Promise<{ success: boolean; channelId: string; channelName: string; error?: string }> {
    try {
      const sendKey = this.config.sendKey
      if (!sendKey) {
        return this.fail('未配置 SendKey')
      }

      const prefixMap: Record<string, string> = {
        live_start: '🔴 开播',
        live_end: '⏹ 下播',
        live_review: '📊 回顾',
        content_monitor: '📢 内容',
      }
      const prefix = prefixMap[payload.type || 'live_review'] || '📊 回顾'
      const title = `${prefix} · ${payload.hostName}`

      let content: string
      if (payload.type === 'live_start') {
        content = `**${title}**

📺 ${payload.overview || ''}
🕐 开播：${payload.date}
📡 平台：${payload.platform}`
      } else if (payload.type === 'live_end') {
        content = `**${title}**

⏱ 直播时长：${payload.duration || '-'}
💰 GMV：${payload.gmv || '-'}
📦 订单：${payload.orders || '-'}

💡 AI 回顾正在生成中，完成后会自动推送`
      } else {
        content = `**${title}**

${payload.overview}

---

💰 GMV：${payload.gmv}
📊 UV价值：${payload.uvValue}
📦 订单：${payload.orders}
👁 最高在线：${payload.viewers}

💡 **优化建议**
${payload.suggestion}

📅 ${payload.date} ⏱ ${payload.duration}`
      }

      const resp = await fetch(`https://sctapi.ftqq.com/${sendKey}.send`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          title,
          desp: content,
        }),
      })

      const data = await resp.json() as { code: number; message: string; data?: { pushid: string } }

      if (data.code !== 0) {
        return this.fail(data.message || '发送失败')
      }

      return this.success()
    } catch (error) {
      return this.fail(error instanceof Error ? error.message : '未知错误')
    }
  }
}
