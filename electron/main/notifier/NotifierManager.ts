import { createLogger } from '#/logger'
import { notifyChannelDao, liveReviewDao } from '#/database'
import { BaseChannel, type NotifyPayload, type NotifyResult } from './channels/BaseChannel'
import { WechatBotChannel } from './channels/WechatBotChannel'
import { FeishuBotChannel } from './channels/FeishuBotChannel'
import { DingtalkChannel } from './channels/DingtalkChannel'
import { TelegramChannel } from './channels/TelegramChannel'
import { EmailChannel } from './channels/EmailChannel'
import { CustomWebhookChannel } from './channels/CustomWebhookChannel'

const logger = createLogger('Notifier')

function createChannel(channelData: {
  id: string
  name: string
  channelType: string
  config: Record<string, string>
}): BaseChannel | null {
  const { id, name, channelType, config } = channelData
  switch (channelType) {
    case 'wechat_bot':
      return new WechatBotChannel(id, name, config)
    case 'feishu_bot':
      return new FeishuBotChannel(id, name, config)
    case 'dingtalk_bot':
      return new DingtalkChannel(id, name, config)
    case 'telegram_bot':
      return new TelegramChannel(id, name, config)
    case 'email':
      return new EmailChannel(id, name, config)
    case 'custom_webhook':
      return new CustomWebhookChannel(id, name, config)
    default:
      logger.warn(`未知渠道类型: ${channelType}`)
      return null
  }
}

export function buildNotifyPayload(
  hostName: string,
  date: string,
  duration: string,
  platform: string,
  overview: string,
  gmv: string,
  uvValue: string,
  orders: string,
  viewers: string,
  highlights: string[],
  suggestion: string,
): NotifyPayload {
  return { hostName, date, duration, platform, overview, gmv, uvValue, orders, viewers, highlights, suggestion }
}

export async function notifyAll(payload: NotifyPayload): Promise<NotifyResult[]> {
  const channels = notifyChannelDao.getEnabledChannels()
  if (channels.length === 0) {
    logger.info('没有启用的通知渠道，跳过推送')
    return []
  }

  logger.info(`开始推送通知到 ${channels.length} 个渠道`)
  const results: NotifyResult[] = []

  for (const ch of channels) {
    const channel = createChannel(ch)
    if (!channel) {
      results.push({ success: false, channelId: ch.id, channelName: ch.name, error: '不支持的渠道类型' })
      continue
    }

    try {
      const result = await channel.send(payload)
      results.push(result)
      logger.info(`通知推送${result.success ? '成功' : '失败'}: ${ch.name} (${ch.channelType})${result.error ? ` - ${result.error}` : ''}`)
    } catch (error) {
      const msg = error instanceof Error ? error.message : String(error)
      results.push({ success: false, channelId: ch.id, channelName: ch.name, error: msg })
      logger.error(`通知推送异常: ${ch.name}`, error)
    }
  }

  return results
}

export async function testChannel(channelId: string): Promise<NotifyResult> {
  const ch = notifyChannelDao.getChannelById(channelId)
  if (!ch) {
    return { success: false, channelId, channelName: '未知', error: '渠道不存在' }
  }

  const channel = createChannel(ch)
  if (!channel) {
    return { success: false, channelId, channelName: ch.name, error: '不支持的渠道类型' }
  }

  const testPayload: NotifyPayload = {
    hostName: '测试主播',
    date: new Date().toLocaleDateString('zh-CN'),
    duration: '0分钟',
    platform: '测试',
    overview: '这是一条测试消息，用于验证通知渠道配置是否正确。',
    gmv: '¥0.00',
    uvValue: '0',
    orders: '0',
    viewers: '0',
    highlights: ['🎉 通知渠道配置测试成功'],
    suggestion: '如收到此消息，说明渠道配置正确。',
  }

  return channel.send(testPayload)
}

export async function getChannelTypes(): Promise<{ value: string; label: string; configFields: { key: string; label: string; placeholder: string; required: boolean }[] }[]> {
  return [
    {
      value: 'wechat_bot',
      label: '企业微信群机器人',
      configFields: [
        { key: 'webhookUrl', label: 'Webhook URL', placeholder: 'https://qyapi.weixin.qq.com/cgi-bin/webhook/send?key=...', required: true },
        { key: 'mentionAll', label: '@所有人 (填 true 或 false)', placeholder: 'false', required: false },
      ],
    },
    {
      value: 'feishu_bot',
      label: '飞书群机器人',
      configFields: [
        { key: 'webhookUrl', label: 'Webhook URL', placeholder: 'https://open.feishu.cn/open-apis/bot/v2/hook/...', required: true },
      ],
    },
    {
      value: 'dingtalk_bot',
      label: '钉钉群机器人',
      configFields: [
        { key: 'webhookUrl', label: 'Webhook URL', placeholder: 'https://oapi.dingtalk.com/robot/send?access_token=...', required: true },
        { key: 'secret', label: '加签密钥 (选填)', placeholder: 'SEC...', required: false },
      ],
    },
    {
      value: 'telegram_bot',
      label: 'Telegram Bot',
      configFields: [
        { key: 'botToken', label: 'Bot Token', placeholder: '123456:ABC-DEF1234...', required: true },
        { key: 'chatId', label: 'Chat ID', placeholder: '-1001234567890', required: true },
      ],
    },
    {
      value: 'email',
      label: '邮件',
      configFields: [
        { key: 'smtpHost', label: 'SMTP 服务器', placeholder: 'smtp.qq.com', required: true },
        { key: 'smtpPort', label: 'SMTP 端口', placeholder: '465', required: true },
        { key: 'smtpUser', label: '发件邮箱', placeholder: 'your@qq.com', required: true },
        { key: 'smtpPass', label: '邮箱密码/授权码', placeholder: '授权码', required: true },
        { key: 'from', label: '发件人名称', placeholder: 'OBA直播工具', required: true },
        { key: 'to', label: '收件人 (多个用逗号分隔)', placeholder: 'a@qq.com,b@qq.com', required: true },
        { key: 'useSSL', label: '使用 SSL (true/false)', placeholder: 'true', required: false },
      ],
    },
    {
      value: 'custom_webhook',
      label: '自定义 Webhook',
      configFields: [
        { key: 'url', label: 'URL', placeholder: 'https://your-api.com/webhook', required: true },
        { key: 'method', label: '请求方法', placeholder: 'POST', required: false },
        { key: 'headers', label: '自定义 Headers (JSON)', placeholder: '{"Authorization":"Bearer xxx"}', required: false },
        { key: 'template', label: '消息模板 (支持 {{hostName}} 等变量)', placeholder: '{"text":"{{overview}}"}', required: false },
      ],
    },
  ]
}
