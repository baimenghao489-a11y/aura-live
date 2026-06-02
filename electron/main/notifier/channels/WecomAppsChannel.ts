import { BaseChannel } from './BaseChannel'
import type { NotifyPayload } from './BaseChannel'

export class WecomAppsChannel extends BaseChannel {
  readonly channelType = 'wecom_app'

  async send(payload: NotifyPayload): Promise<{ success: boolean; channelId: string; channelName: string; error?: string }> {
    try {
      const corpId = this.config.corpId
      const agentId = this.config.agentId
      const corpSecret = this.config.corpSecret
      if (!corpId || !agentId || !corpSecret) {
        return this.fail('企业微信应用配置不完整')
      }

      const accessToken = await this.getAccessToken(corpId, corpSecret)
      if (!accessToken) {
        return this.fail('获取企业微信 access_token 失败')
      }

      const pushUrl = `https://qyapi.weixin.qq.com/cgi-bin/message/send?access_token=${accessToken}`

      const prefixMap: Record<string, string> = {
        live_start: '🔴 开播啦',
        live_end: '⏹ 已下播',
        live_review: '📊 直播回顾',
        content_monitor: '📢 内容监测',
      }
      const prefix = prefixMap[payload.type || 'live_review'] || '📊 直播回顾'
      const isContentMonitor = payload.type === 'content_monitor'
      const isLiveStart = payload.type === 'live_start'
      const isLiveEnd = payload.type === 'live_end'

      let description: string
      if (isContentMonitor) {
        description = `📝 内容标题\n${payload.overview}\n\n🕐 发布时间\n${payload.date}\n\n平台: ${payload.platform}`
      } else if (isLiveStart) {
        description = `🔴 ${payload.hostName} 正在直播\n\n📺 ${payload.overview || ''}\n\n🕐 开播时间\n${payload.date}\n📡 平台：${payload.platform}`
      } else if (isLiveEnd) {
        description = `⏹ ${payload.hostName} 已结束本次直播\n\n⏱ 直播时长：${payload.duration || '-'}\n💰 GMV：${payload.gmv || '-'}\n📦 订单：${payload.orders || '-'}\n\n💡 AI 回顾正在生成中，完成后会自动推送`
      } else {
        const highlightList = payload.highlights.slice(0, 3).map(h => `• ${h}`).join('\n')
        description = `🎯 本场概览\n${payload.overview}\n\n💰 GMV：${payload.gmv}　📊 UV价值：${payload.uvValue}\n📦 订单：${payload.orders}　👁 最高在线：${payload.viewers}\n\n✨ 高光时刻\n${highlightList || '- 暂无数据'}\n\n💡 优化建议\n${payload.suggestion}\n\n📅 ${payload.date}　⏱ ${payload.duration}`
      }

      const body: Record<string, unknown> = {
        touser: '@all',
        agentid: Number(agentId),
        safe: 0,
        enable_id_trans: 0,
        enable_duplicate_check: 0,
        duplicate_check_interval: 1800,
        msgtype: 'textcard',
        textcard: {
          title: `${prefix} · ${payload.hostName}`,
          description,
          url: payload.detailUrl || 'https://www.baidu.com',
          btntxt: '查看详情',
        },
      }

      const resp = await fetch(pushUrl, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      })

      const data = await resp.json() as { errcode: number; errmsg: string }

      if (data.errcode !== 0) {
        return this.fail(data.errmsg || '发送失败')
      }

      return this.success()
    } catch (error) {
      return this.fail(error instanceof Error ? error.message : '未知错误')
    }
  }

  private async getAccessToken(corpId: string, corpSecret: string): Promise<string | null> {
    try {
      const url = `https://qyapi.weixin.qq.com/cgi-bin/gettoken?corpid=${corpId}&corpsecret=${corpSecret}`
      const resp = await fetch(url)
      const data = await resp.json() as { errcode: number; errmsg: string; access_token?: string }
      if (data.errcode !== 0) {
        return null
      }
      return data.access_token || null
    } catch {
      return null
    }
  }
}
