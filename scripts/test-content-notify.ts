import { notifyAll, buildNotifyPayload } from '../electron/main/notifier/NotifierManager.js'

async function main() {
  console.log('=== 内容监测推送测试 ===\n')

  const payload = buildNotifyPayload(
    '测试博主_画丫花',
    new Date().toLocaleDateString('zh-CN'),
    '',
    'douyin',
    '【测试】这是一条测试内容推送\n用于验证内容监测的通知渠道是否正常',
    '',
    '',
    '',
    '',
    ['🎯 测试高光1: 验证推送链路'],
    '请确认收到此消息，说明内容监测推送正常',
    'content_monitor',
  )

  console.log('推送内容:', JSON.stringify(payload, null, 2))
  console.log('')

  const results = await notifyAll(payload)
  console.log(`\n推送结果 (${results.length} 个渠道):`)
  for (const r of results) {
    console.log(`  [${r.success ? '✅' : '❌'}] ${r.channelName}${r.error ? ` - ${r.error}` : ''}`)
  }
}

main().catch(console.error)
