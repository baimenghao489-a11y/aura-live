import axios from 'axios'
import * as fs from 'node:fs'
import * as path from 'node:path'

const COOKIE_FILE = path.join(process.cwd(), 'douyin-cookie.json')

function getCookie(): string {
  try { return JSON.parse(fs.readFileSync(COOKIE_FILE, 'utf-8')).cookie || '' }
  catch { return '' }
}

function saveJson(name: string, data: any): void {
  const dir = path.join(process.cwd(), 'scripts', 'test-output')
  fs.mkdirSync(dir, { recursive: true })
  fs.writeFileSync(path.join(dir, name), JSON.stringify(data, null, 2))
  console.log(`  已保存: scripts/test-output/${name}`)
}

async function main() {
  const cookie = getCookie()
  console.log(`Cookie 长度: ${cookie.length}`)

  // 从 Cookie 里提取 roomId 当 web_rid 测试
  const roomIdMatch = cookie.match(/roomId\\%22\\%3A\\%22(\d+)/)
  const liveUrlMatch = cookie.match(/live\.douyin\.com\/(\d+)/)
  console.log(`从 Cookie 提取 roomId: ${roomIdMatch?.[1]}`)
  console.log(`从 Cookie 提取 liveUrl: ${liveUrlMatch?.[1]}`)

  // 用几个不同 web_rid 测试
  const testIds = [
    { label: '从Cookie提取的roomId', id: roomIdMatch?.[1] },
    { label: '从Cookie提取的直播间号', id: liveUrlMatch?.[1] },
    { label: '715393801498(超哥讲故事)', id: '715393801498' },
    { label: '725328693736(雨曼曼)', id: '725328693736' },
  ].filter(t => t.id)

  for (const { label, id } of testIds) {
    try {
      console.log(`\n=== ${label}: ${id} ===`)
      const res = await axios.get('https://live.douyin.com/webcast/room/web/enter/', {
        params: {
          aid: 6383, app_name: 'douyin_web', live_id: 1,
          device_platform: 'web', language: 'zh-CN',
          cookie_enabled: 'true', screen_width: 1920, screen_height: 1080,
          browser_language: 'zh-CN', browser_platform: 'Win32',
          browser_name: 'Chrome', browser_version: '120.0.0.0',
          web_rid: id,
          'Room-Enter-User-Login-Ab': 0,
          is_need_double_stream: 'false', enter_from: 'web_live',
        },
        headers: {
          Cookie: cookie,
          'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
          Referer: `https://live.douyin.com/${id}`,
          'Accept-Language': 'zh-CN,zh;q=0.9',
        },
        timeout: 15000,
      })

      const data = res.data?.data
      const sc = res.data?.status_code
      const rs = data?.room_status
      console.log(`  status_code=${sc}, room_status=${rs}`)

      const room = data?.data?.[0] || {}
      const user = data?.user || {}
      console.log(`  nickname: ${user?.nickname || '(无)'}`)
      console.log(`  like_count: ${room?.like_count}, user_count_str: ${room?.user_count_str}`)
      if (room?.stats) console.log(`  stats: ${JSON.stringify(room.stats)}`)
      if (room?.gift) console.log(`  gift: ${JSON.stringify(room.gift)}`)

      const secUid = user?.sec_uid || room?.owner?.sec_uid || ''
      if (secUid) {
        console.log(`  sec_uid=${secUid}, 查询用户详情...`)
        try {
          const up = await axios.get('https://www.douyin.com/aweme/v1/web/user/profile/other/', {
            params: { sec_user_id: secUid, address_book_access: 2, from_user_page: '1', publish_video_strategy_type: '2' },
            headers: {
              Cookie: cookie,
              'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
              Referer: 'https://www.douyin.com/',
              'Accept-Language': 'zh-CN,zh;q=0.9',
            },
            timeout: 15000,
          })
          const u = up.data?.user
          if (u) {
            console.log(`  follow_info: following=${u.following_count}, follower=${u.follower_count}, total_favorited=${u.total_favorited}`)
            console.log(`  aweme_count=${u.aweme_count}, unique_id=${u.unique_id}`)
          }
          saveJson(`user_${id}.json`, up.data)
        } catch (e: any) { console.log(`  user profile 失败: ${e.message}`) }
      }

      saveJson(`room_${id}.json`, res.data)

    } catch (e: any) {
      console.log(`  失败: ${e.message}`)
    }
  }

  console.log('\n全部完成')
}

main()
