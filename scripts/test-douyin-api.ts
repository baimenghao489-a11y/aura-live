import axios from 'axios'
import * as fs from 'node:fs'
import * as path from 'node:path'

const COOKIE_FILE = path.join(process.cwd(), 'douyin-cookie.json')

function getCookie(): string {
  try { return JSON.parse(fs.readFileSync(COOKIE_FILE, 'utf-8')).cookie || '' }
  catch { return '' }
}

async function main() {
  const cookie = getCookie()
  console.log(`Cookie 长度: ${cookie.length}`)

  // 测试 2 个端点：
  // 1) room/web/enter (我们现在用的)
  // 2) room/reflow/info (Evil0ctal 项目的另一个端点，用 room_id)
  const webRid = '715393801498'  // 超哥讲故事

  const headers = {
    Cookie: cookie,
    'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
    Referer: `https://live.douyin.com/${webRid}`,
    'Accept-Language': 'zh-CN,zh;q=0.9',
  }

  // 先查 room/web/enter 拿 room_id
  console.log(`\n=== 1) room/web/enter (web_rid=${webRid}) ===`)
  const enterRes = await axios.get('https://live.douyin.com/webcast/room/web/enter/', {
    params: {
      aid: 6383, app_name: 'douyin_web', live_id: 1,
      device_platform: 'web', language: 'zh-CN',
      cookie_enabled: 'true', screen_width: 1920, screen_height: 1080,
      browser_language: 'zh-CN', browser_platform: 'Win32',
      browser_name: 'Chrome', browser_version: '120.0.0.0',
      web_rid: webRid,
      'Room-Enter-User-Login-Ab': 0,
      is_need_double_stream: 'false', enter_from: 'web_live',
    },
    headers, timeout: 15000,
  })
  const ed = enterRes.data?.data
  console.log(`  room_status=${ed?.room_status}`)
  const room = ed?.data?.[0] || {}
  const roomId = room?.id_str || room?.id || ''
  const liveUrl = room?.stream_url?.live_core_sdk_data?.pull_data?.stream_data || ''
  console.log(`  roomId=${roomId}`)
  console.log(`  like_count=${room?.like_count}`)

  // 找 create_time 等时间字段
  const roomJson = JSON.stringify(room)
  const timeKeys = roomJson.match(/"\w*time\w*"\s*:\s*\d+/g)
  if (timeKeys) console.log(`  时间字段: ${timeKeys.slice(0, 10).join(', ')}`)

  // 尝试提取 start_time
  let startTime = room?.create_time || room?.start_time || room?.live_start_time
  console.log(`  room.start_time=${startTime || '无'}`)
  const duration = room?.duration || room?.live_duration
  console.log(`  room.duration=${duration || '无'}`)

  console.log('\n=== 2) reflow/info (room_id=${roomId}) ===')
  if (roomId) {
    try {
      const refRes = await axios.get('https://webcast.amemv.com/webcast/room/reflow/info/', {
        params: {
          type_id: 0, live_id: 1, room_id: roomId,
          sec_user_id: '', version_code: '99.99.99',
          app_id: 1128,
        },
        headers, timeout: 15000,
      })
      const refData = refRes.data?.data
      if (refData) {
        const refJson = JSON.stringify(refData)
        const refTimeKeys = refJson.match(/"\w*time\w*"\s*:\s*\d+/g)
        if (refTimeKeys) console.log(`  reflow 时间字段: ${refTimeKeys.slice(0, 15).join(', ')}`)
        else console.log('  reflow 无时间字段')
        const refStr = JSON.stringify(refData, null, 2).substring(0, 3000)
        console.log(`  reflow 数据:\n${refStr}`)
      }
    } catch (e: any) {
      console.log(`  reflow 失败: ${e.message}`)
    }
  } else {
    console.log('  无 roomId，跳过 reflow')
  }

  console.log('\n全部完成')
}

main()
