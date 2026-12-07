import type { NotifyPayload } from '../channels/BaseChannel'

function titlePrefix(payload: NotifyPayload): string {
  switch (payload.type) {
    case 'live_start': return '🔴 开播啦'
    case 'live_end': return '⏹ 已下播'
    case 'content_monitor': return '📢 内容监测'
    case 'live_review': return '📊 直播回顾'
    default: return '📊 直播回顾'
  }
}

function headerEmoji(payload: NotifyPayload): { emoji: string; template: string } {
  switch (payload.type) {
    case 'live_start': return { emoji: '🔴', template: 'red' }
    case 'live_end': return { emoji: '⏹', template: 'orange' }
    case 'content_monitor': return { emoji: '📢', template: 'green' }
    case 'live_review': return { emoji: '📊', template: 'blue' }
    default: return { emoji: '📊', template: 'blue' }
  }
}

export function formatMarkdown(payload: NotifyPayload): string {
  const highlightList = payload.highlights.slice(0, 3).map(h => `- ${h}`).join('\n')

  if (payload.type === 'live_start') {
    return `🔴 **开播啦 · ${payload.hostName}**

${payload.hostName} 正在直播

📺 **${payload.overview || ''}**

🕐 开播时间：${payload.date}
📡 平台：${payload.platform}`
  }

  if (payload.type === 'live_end') {
    return `⏹ **已下播 · ${payload.hostName}**

${payload.hostName} 已结束本次直播

⏱ 直播时长：${payload.duration}
💰 GMV：${payload.gmv}
📦 订单：${payload.orders}

---
💡 AI 回顾正在生成中，完成后会自动推送`
  }

  if (payload.type === 'content_monitor') {
    return `📢 **内容监测 · ${payload.hostName}**

📝 **内容标题**
${payload.overview}

🕐 **日期**
${payload.date}`
  }

  return `📊 **直播回顾 · ${payload.hostName}**

🎯 **本场概览**
${payload.overview}

---
💰 GMV：${payload.gmv}　　UV价值：${payload.uvValue}
📦 订单：${payload.orders}　　最高在线：${payload.viewers}

✨ **高光时刻**
${highlightList || '- 暂无数据'}

💡 **优化建议**
${payload.suggestion}

---
📅 ${payload.date}`
}

export function formatCard(payload: NotifyPayload): Record<string, unknown> {
  const highlightList = payload.highlights.slice(0, 3).map(h => ({ tag: 'text', text: h }))
  const { emoji, template } = headerEmoji(payload)

  if (payload.type === 'live_start') {
    return {
      msg_type: 'interactive',
      card: {
        header: {
          title: { tag: 'plain_text', content: `🔴 开播啦 · ${payload.hostName}` },
          template: 'red',
        },
        elements: [
          {
            tag: 'markdown',
            content: `**${payload.hostName}** 正在直播\n\n📺 **${payload.overview || ''}**`,
          },
          { tag: 'hr' },
          {
            tag: 'note',
            elements: [
              { tag: 'plain_text', content: `🕐 开播时间：${payload.date}` },
              { tag: 'plain_text', content: `📡 平台：${payload.platform}` },
            ],
          },
        ],
      },
    }
  }

  if (payload.type === 'live_end') {
    return {
      msg_type: 'interactive',
      card: {
        header: {
          title: { tag: 'plain_text', content: `⏹ 已下播 · ${payload.hostName}` },
          template: 'orange',
        },
        elements: [
          {
            tag: 'markdown',
            content: `**${payload.hostName}** 已结束本次直播`,
          },
          {
            tag: 'div',
            fields: [
              { is_short: true, text: { tag: 'lark_md', content: `⏱ **直播时长**\n${payload.duration || '-'}` } },
              { is_short: true, text: { tag: 'lark_md', content: `💰 **GMV**\n${payload.gmv || '-'}` } },
              { is_short: true, text: { tag: 'lark_md', content: `📦 **订单**\n${payload.orders || '-'}` } },
              { is_short: true, text: { tag: 'lark_md', content: `👁 **最高在线**\n${payload.viewers || '-'}` } },
            ],
          },
          { tag: 'hr' },
          {
            tag: 'markdown',
            content: `💡 AI 回顾正在生成中，完成后会自动推送`,
          },
        ],
      },
    }
  }

  if (payload.type === 'content_monitor') {
    return {
      msg_type: 'interactive',
      card: {
        header: {
          title: { tag: 'plain_text', content: `📢 内容监测 · ${payload.hostName}` },
          template: 'green',
        },
        elements: [
          {
            tag: 'markdown',
            content: `📝 **内容标题**\n${payload.overview}`,
          },
          {
            tag: 'markdown',
            content: `🕐 **发布日期**\n${payload.date}`,
          },
          { tag: 'hr' },
          {
            tag: 'note',
            elements: [
              { tag: 'plain_text', content: `平台: ${payload.platform}` },
            ],
          },
        ],
      },
    }
  }

  return {
    msg_type: 'interactive',
    card: {
      header: {
        title: { tag: 'plain_text', content: `📊 直播回顾 · ${payload.hostName}` },
        template: 'blue',
      },
      elements: [
        {
          tag: 'markdown',
          content: `🎯 **本场概览**\n${payload.overview}`,
        },
        {
          tag: 'div',
          fields: [
            { is_short: true, text: { tag: 'lark_md', content: `💰 **GMV**\n${payload.gmv}` } },
            { is_short: true, text: { tag: 'lark_md', content: `📊 **UV价值**\n${payload.uvValue}` } },
            { is_short: true, text: { tag: 'lark_md', content: `📦 **订单数**\n${payload.orders}` } },
            { is_short: true, text: { tag: 'lark_md', content: `👁 **最高在线**\n${payload.viewers}` } },
          ],
        },
        {
          tag: 'markdown',
          content: `✨ **高光时刻**\n${payload.highlights.slice(0, 3).map(h => `- ${h}`).join('\n')}`,
        },
        {
          tag: 'markdown',
          content: `💡 **优化建议**\n${payload.suggestion}`,
        },
        {
          tag: 'note',
          elements: [
            { tag: 'plain_text', content: `📅 ${payload.date}　⏱ ${payload.duration}` },
          ],
        },
      ],
    },
  }
}

export function formatHtml(payload: NotifyPayload): string {
  const highlightList = payload.highlights.slice(0, 3).map(h => `<li>${h}</li>`).join('')

  const prefix = titlePrefix(payload)
  const isLiveStart = payload.type === 'live_start'
  const isLiveEnd = payload.type === 'live_end'
  const isContentMonitor = payload.type === 'content_monitor'

  const headerColor = isLiveStart
    ? 'linear-gradient(135deg, #ef4444 0%, #f87171 100%)'
    : isLiveEnd
      ? 'linear-gradient(135deg, #f59e0b 0%, #fbbf24 100%)'
      : isContentMonitor
        ? 'linear-gradient(135deg, #10b981 0%, #34d399 100%)'
        : 'linear-gradient(135deg, #667eea 0%, #764ba2 100%)'

  return `
<!DOCTYPE html>
<html>
<head><meta charset="utf-8"><style>
  body { font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif; max-width: 600px; margin: 0 auto; padding: 20px; color: #333; }
  .header { background: ${headerColor}; color: white; padding: 24px; border-radius: 12px; margin-bottom: 20px; }
  .header h1 { margin: 0 0 8px; font-size: 20px; }
  .header p { margin: 0; opacity: 0.9; font-size: 14px; }
  .card { background: #f8f9fa; border-radius: 8px; padding: 16px; margin-bottom: 16px; }
  .card h3 { margin: 0 0 12px; font-size: 16px; }
  .metrics { display: grid; grid-template-columns: 1fr 1fr; gap: 12px; }
  .metric { background: white; border-radius: 6px; padding: 12px; text-align: center; }
  .metric .value { font-size: 20px; font-weight: bold; color: #667eea; }
  .metric .label { font-size: 12px; color: #666; margin-top: 4px; }
  ul { margin: 0; padding-left: 20px; }
  li { margin-bottom: 6px; }
  .footer { text-align: center; color: #999; font-size: 12px; margin-top: 20px; }
  .live-banner { text-align: center; padding: 16px; font-size: 16px; }
  .live-dot { display: inline-block; width: 12px; height: 12px; background: #ef4444; border-radius: 50%; margin-right: 8px; animation: pulse 1.5s infinite; }
  @keyframes pulse { 0%, 100% { opacity: 1; } 50% { opacity: 0.4; } }
</style></head>
<body>
  <div class="header">
    <h1>${prefix} · ${payload.hostName}</h1>
    <p>${payload.platform} · ${payload.date}${!isContentMonitor ? ` · 时长 ${payload.duration}` : ''}</p>
  </div>

  ${isLiveStart ? `
  <div class="card">
    <div class="live-banner"><span class="live-dot"></span><strong>${payload.hostName}</strong> 正在直播</div>
    <p style="text-align:center; font-size:18px; margin: 8px 0;"><strong>${payload.overview || ''}</strong></p>
  </div>` : ''}

  ${isLiveEnd ? `
  <div class="card">
    <p style="text-align:center; font-size:16px;">${payload.hostName} 已结束本次直播</p>
  </div>
  <div class="card">
    <h3>📈 本场数据</h3>
    <div class="metrics">
      <div class="metric"><div class="value">${payload.duration || '-'}</div><div class="label">直播时长</div></div>
      <div class="metric"><div class="value">${payload.gmv || '-'}</div><div class="label">GMV</div></div>
      <div class="metric"><div class="value">${payload.orders || '-'}</div><div class="label">订单数</div></div>
      <div class="metric"><div class="value">${payload.viewers || '-'}</div><div class="label">最高在线</div></div>
    </div>
  </div>
  <div class="card">
    <p style="text-align:center; color:#666;">💡 AI 回顾正在生成中，完成后会自动推送</p>
  </div>` : ''}

  ${isContentMonitor ? `
  <div class="card">
    <h3>🎯 内容标题</h3>
    <p>${payload.overview}</p>
  </div>` : ''}

  ${payload.type === 'live_review' ? `
  <div class="card">
    <h3>🎯 本场概览</h3>
    <p>${payload.overview}</p>
  </div>
  <div class="card">
    <h3>📈 核心数据</h3>
    <div class="metrics">
      <div class="metric"><div class="value">${payload.gmv}</div><div class="label">GMV</div></div>
      <div class="metric"><div class="value">${payload.uvValue}</div><div class="label">UV价值</div></div>
      <div class="metric"><div class="value">${payload.orders}</div><div class="label">订单数</div></div>
      <div class="metric"><div class="value">${payload.viewers}</div><div class="label">最高在线</div></div>
    </div>
  </div>
  <div class="card">
    <h3>✨ 高光时刻</h3>
    <ul>${highlightList || '<li>暂无数据</li>'}</ul>
  </div>
  <div class="card">
    <h3>💡 优化建议</h3>
    <p>${payload.suggestion}</p>
  </div>` : ''}

  <div class="footer">
    由 OBA 直播工具自动生成
  </div>
</body>
</html>`
}
