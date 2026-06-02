import { BaseChannel } from './BaseChannel'
import type { NotifyPayload } from './BaseChannel'
import { formatHtml } from '../formatters/MessageFormatter'

export class EmailChannel extends BaseChannel {
  readonly channelType = 'email'

  async send(payload: NotifyPayload): Promise<{ success: boolean; channelId: string; channelName: string; error?: string }> {
    try {
      const { smtpHost, smtpPort, smtpUser, smtpPass, from, to, useSSL } = this.config
      if (!smtpHost || !smtpUser || !smtpPass || !from || !to) {
        return this.fail('SMTP 配置不完整')
      }

      const html = formatHtml(payload)
      const prefixMap: Record<string, string> = {
        live_start: '🔴 开播提醒',
        live_end: '⏹ 下播通知',
        live_review: '📊 直播回顾',
        content_monitor: '📢 内容监测',
      }
      const prefix = prefixMap[payload.type || 'live_review'] || '📊 直播回顾'
      const subject = `${prefix} · ${payload.hostName} - ${payload.date}`

      const recipients = to.split(',').map(s => s.trim())

      const nodemailer: any = await import('nodemailer').catch(() => null)
      if (!nodemailer) {
        return this.fail('nodemailer 未安装，请在终端执行: npm add nodemailer')
      }

      const transporter = nodemailer.createTransport({
        host: smtpHost,
        port: Number(smtpPort) || 465,
        secure: useSSL !== 'false',
        auth: { user: smtpUser, pass: smtpPass },
      })

      await transporter.sendMail({
        from,
        to: recipients.join(','),
        subject,
        html,
      })

      return this.success()
    } catch (error) {
      return this.fail(error instanceof Error ? error.message : '未知错误')
    }
  }
}
