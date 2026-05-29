import type { NotifyPayload } from '../channels/BaseChannel'

export function formatMarkdown(payload: NotifyPayload): string {
  const highlightList = payload.highlights.slice(0, 3).map(h => `- ${h}`).join('\n')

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
📅 ${payload.date}　　⏱ 时长：${payload.duration}`
}

export function formatCard(payload: NotifyPayload): Record<string, unknown> {
  const highlightList = payload.highlights.slice(0, 3).map(h => ({ tag: 'text', text: h }))

  return {
    msgtype: 'interactive',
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

  return `
<!DOCTYPE html>
<html>
<head><meta charset="utf-8"><style>
  body { font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif; max-width: 600px; margin: 0 auto; padding: 20px; color: #333; }
  .header { background: linear-gradient(135deg, #667eea 0%, #764ba2 100%); color: white; padding: 24px; border-radius: 12px; margin-bottom: 20px; }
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
</style></head>
<body>
  <div class="header">
    <h1>📊 直播回顾 · ${payload.hostName}</h1>
    <p>${payload.platform} · ${payload.date} · 时长 ${payload.duration}</p>
  </div>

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
  </div>

  <div class="footer">
    由 OBA 直播工具自动生成
  </div>
</body>
</html>`
}
