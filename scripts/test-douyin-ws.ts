import WebSocket from 'ws'
import axios from 'axios'
import pako from 'pako'
import crypto from 'node:crypto'
import * as fs from 'node:fs'
import * as path from 'node:path'
import { chromium } from 'playwright-extra'
import stealth from 'puppeteer-extra-plugin-stealth'

import {
  decodePushFrame,
  decodeResponse,
  decodeChatMessage,
  decodeGiftMessage,
  decodeLikeMessage,
  decodeMemberMessage,
  decodeSocialMessage,
  decodeRoomUserSeqMessage,
  decodeRoomStatsMessage,
} from '../electron/main/platforms/douyin/liveWS/model'

chromium.use(stealth())

const USER_AGENT = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/134.0.0.0 Safari/537.36'
const BROWSER_VERSION = '5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/134.0.0.0 Safari/537.36'
const VERSION = '1.0.15'
const BASE_WS_URL = 'wss://webcast5-ws-web-lf.douyin.com/webcast/im/push/v2/'
const HEARTBEAT_BYTES = new Uint8Array([0x3A, 0x02, 0x68, 0x62])

const COOKIE_FILE = path.join(process.cwd(), 'douyin-cookie.json')
function getSavedCookie(): string {
  try { return JSON.parse(fs.readFileSync(COOKIE_FILE, 'utf-8')).cookie || '' }
  catch { return '' }
}

function pad(n: number): string {
  return n.toString().padStart(2, '0')
}
function now(): string {
  const d = new Date()
  return `${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`
}
function log(tag: string, msg: string) {
  console.log(`[${now()}] [${tag}] ${msg}`)
}

function writeVarint(value: number): number[] {
  const bytes: number[] = []
  let v = value >>> 0
  while (v > 127) {
    bytes.push((v & 0x7F) | 0x80)
    v >>>= 7
  }
  bytes.push(v & 0x7F)
  return bytes
}

function buildPushFrame(logId: number, payloadType: string): Uint8Array {
  const parts: number[] = []
  if (logId > 0) {
    parts.push(0x10)
    parts.push(...writeVarint(logId))
  }
  parts.push(0x3A)
  parts.push(payloadType.length)
  for (let i = 0; i < payloadType.length; i++) {
    parts.push(payloadType.charCodeAt(i))
  }
  return new Uint8Array(parts)
}

function buildAckFrame(logId: number, internalExt: string): Uint8Array {
  const parts: number[] = []
  if (logId > 0) {
    parts.push(0x10)
    parts.push(...writeVarint(logId))
  }
  const typeBytes = [0x61, 0x63, 0x6B]
  parts.push(0x3A)
  parts.push(typeBytes.length)
  parts.push(...typeBytes)
  const extBytes: number[] = []
  for (let i = 0; i < internalExt.length; i++) {
    extBytes.push(internalExt.charCodeAt(i))
  }
  const ackPayload: number[] = []
  ackPayload.push(0x0A)
  ackPayload.push(...writeVarint(extBytes.length))
  ackPayload.push(...extBytes)
  parts.push(0x42)
  parts.push(...writeVarint(ackPayload.length))
  parts.push(...ackPayload)
  return new Uint8Array(parts)
}

function generateMsToken(length = 184): string {
  const chars = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_='
  let result = ''
  for (let i = 0; i < length; i++) {
    result += chars.charAt(Math.floor(Math.random() * chars.length))
  }
  return result
}

function generateUniqueId(): string {
  let result = ''
  for (let i = 0; i < 19; i++) {
    result += Math.floor(Math.random() * 10).toString()
  }
  return result
}

function makeUrlParams(params: Record<string, string | number | boolean>): string {
  const parts: string[] = []
  for (const [k, v] of Object.entries(params)) {
    if (v !== undefined && v !== null && v !== '') {
      parts.push(`${encodeURIComponent(k)}=${encodeURIComponent(String(v))}`)
    }
  }
  return parts.join('&')
}

async function getRoomInfo(webRid: string): Promise<{
  roomId: string
  uniqueId: string
  cookie: string
  hostName: string
  title: string
  isLiving: boolean
  viewerCount: number
}> {
  log('API', `查询直播间 web_rid=${webRid}...`)
  const savedCookie = getSavedCookie()
  const headers: Record<string, string> = {
    'User-Agent': USER_AGENT,
    Referer: `https://live.douyin.com/${webRid}`,
  }
  if (savedCookie) {
    headers['Cookie'] = savedCookie
    log('API', `已加载 Cookie (${savedCookie.length} 字符)`)
  }
  const res = await axios.get('https://live.douyin.com/webcast/room/web/enter/', {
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
    timeout: 15000,
    headers,
  })

  const data = res.data?.data
  if (!data) throw new Error('API 无返回数据')

  const roomData = data.data?.[0] || {}
  const roomUser = data.user || {}
  const isLiving = data.room_status === 0

  const roomId = String(roomUser?.room_id || roomData?.id_str || '')
  const uniqueId = String(roomUser?.unique_id || roomUser?.display_id || generateUniqueId())
  const cookie = savedCookie

  log('API', `room_status=${data.room_status} isLiving=${isLiving}`)
  log('API', `host=${roomUser?.nickname} title=${roomData?.title}`)
  log('API', `roomId=${roomId} uniqueId=${uniqueId}`)

  return {
    roomId,
    uniqueId,
    cookie,
    hostName: roomUser?.nickname || '',
    title: roomData?.title || '',
    isLiving,
    viewerCount: parseInt(roomData?.user_count_str || '0', 10) || 0,
  }
}

async function fetchImInfo(roomId: string, uniqueId: string, webRid: string, cookie: string): Promise<{ cursor: string; internalExt: string }> {
  const msToken = generateMsToken(184)
  const { getAbogus } = await import('../electron/main/platforms/douyin/liveWS/abogus.js')

  const params: Record<string, any> = {
    aid: 6383,
    app_name: 'douyin_web',
    browser_language: 'zh-CN',
    browser_name: 'Mozilla',
    browser_online: true,
    browser_platform: 'Win32',
    browser_version: BROWSER_VERSION,
    cookie_enabled: true,
    cursor: '',
    device_id: '',
    device_platform: 'web',
    did_rule: 3,
    endpoint: 'live_pc',
    fetch_rule: 1,
    identity: 'audience',
    insert_task_id: '',
    internal_ext: '',
    last_rtt: 0,
    live_id: 1,
    live_reason: '',
    need_persist_msg_count: 15,
    resp_content_type: 'protobuf',
    room_id: roomId,
    screen_height: 1080,
    screen_width: 1920,
    support_wrds: 1,
    tz_name: 'Asia/Shanghai',
    user_unique_id: uniqueId,
    version_code: 180800,
    msToken,
  }

  const paramStr = makeUrlParams({ ...params, live_pc: roomId })
  const aBogus = getAbogus(paramStr, USER_AGENT)
  params.live_pc = roomId
  params.a_bogus = aBogus

  log('IM', '请求 im/fetch...')
  const res = await axios.get(`https://live.douyin.com/webcast/im/fetch/?${makeUrlParams(params)}`, {
    headers: {
      Cookie: cookie,
      'User-Agent': USER_AGENT,
      Referer: `https://live.douyin.com/${webRid}`,
      'Accept-Language': 'zh-CN,zh;q=0.9',
    },
    responseType: 'arraybuffer',
    timeout: 15000,
  })

  const data = new Uint8Array(res.data)

  try {
    const text = new TextDecoder().decode(data)
    if (text.includes('{')) {
      const json = JSON.parse(text)
      log('IM', `im/fetch 返回JSON: status_code=${json.status_code}`)
      const now = Date.now()
      return {
        cursor: `r-${roomId}_d-1_u-1_fh-0_t-${now}`,
        internalExt: `internal_src:dim|wss_push_room_id:${roomId}|wss_push_did:${uniqueId}|first_req_ms:${now}|fetch_time:${now}|seq:1|wss_info:0-${now}-0-0|wrds_v:0`,
      }
    }
  } catch {}

  const decoded = decodeResponse(data)
  const cursor = decoded.cursor || ''
  const internalExt = decoded.internalExt || ''
  log('IM', `im/fetch 成功 cursor=${cursor.substring(0, 30)}...`)
  return { cursor, internalExt }
}

async function initSignature(): Promise<import('playwright').Page> {
  log('SIGN', '启动浏览器计算签名...')
  const browser = await chromium.launch({ headless: true })
  const page = await browser.newPage()
  await page.goto('https://live.douyin.com/', {
    waitUntil: 'domcontentloaded',
    timeout: 30000,
  })

  let loaded = false
  for (let i = 0; i < 10; i++) {
    const hasSign = await page.evaluate(() => !!(window as any).byted_acrawler?.frontierSign).catch(() => false)
    if (hasSign) { loaded = true; break }
    log('SIGN', `等待 byted_acrawler 加载 (${i + 1}/10)...`)
    await new Promise(r => setTimeout(r, 3000))
  }

  if (!loaded) throw new Error('byted_acrawler 加载失败')
  log('SIGN', '签名服务就绪')
  return page
}

async function getSignature(page: import('playwright').Page, roomId: string, uniqueId: string): Promise<string> {
  const rawStub = `live_id=1,aid=6383,version_code=180800,webcast_sdk_version=1.0.15,room_id=${roomId},sub_room_id=,sub_channel_id=,did_rule=3,user_unique_id=${uniqueId},device_platform=web,device_type=,ac=,identity=audience`
  const md5Hash = crypto.createHash('md5').update(rawStub).digest('hex')
  log('SIGN', `MD5: ${md5Hash}`)

  const result = await page.evaluate((hash) => {
    const res = (window as any).byted_acrawler?.frontierSign({ 'X-MS-STUB': hash })
    return res?.['X-Bogus'] || ''
  }, md5Hash)

  log('SIGN', `签名 length=${result.length}`)
  return result
}

function buildWsUrl(roomId: string, uniqueId: string, cursor: string, internalExt: string, signature: string): string {
  const params: Record<string, string | number | boolean> = {
    aid: 6383,
    app_name: 'douyin_web',
    browser_language: 'zh-CN',
    browser_name: 'Mozilla',
    browser_online: true,
    browser_platform: 'Win32',
    browser_version: BROWSER_VERSION,
    compress: 'gzip',
    cursor,
    device_platform: 'web',
    did_rule: 3,
    host: 'https://live.douyin.com',
    identity: 'audience',
    im_path: '/webcast/im/fetch/',
    internal_ext: internalExt,
    live_id: 1,
    live_reason: '',
    need_persist_msg_count: 15,
    room_id: roomId,
    screen_height: 1080,
    screen_width: 1920,
    signature,
    support_wrds: 1,
    tz_name: 'Asia/Shanghai',
    user_unique_id: uniqueId,
    version_code: 180800,
    webcast_sdk_version: VERSION,
  }
  return `${BASE_WS_URL}?${makeUrlParams(params)}`
}

function handleMessage(msg: any, msgIndex: number, hostName: string): boolean {
  const method = msg?.method || ''
  if (!method || !msg.payload) return false

  if (msgIndex < 3) {
    log('WS', `收到消息类型: ${method}`)
  }

  switch (method) {
    case 'WebcastChatMessage': {
      const chat = decodeChatMessage(new Uint8Array(msg.payload))
      if (chat?.content) {
        console.log(`\n  💬 [弹幕] ${(chat.user as any)?.nickname || '匿名'}: ${chat.content}`)
        return true
      }
      break
    }
    case 'WebcastGiftMessage': {
      const gift = decodeGiftMessage(new Uint8Array(msg.payload))
      const giftName = (gift as any)?.gift?.name
      if (giftName) {
        console.log(`\n  🎁 [礼物] ${(gift.user as any)?.nickname || '匿名'} 送出 ${giftName} x${gift.repeatCount || 1}`)
        return true
      }
      break
    }
    case 'WebcastLikeMessage': {
      const like = decodeLikeMessage(new Uint8Array(msg.payload))
      if (like?.count) {
        console.log(`\n  👍 [点赞] ${(like.user as any)?.nickname || '匿名'} x${like.count}`)
        return true
      }
      break
    }
    case 'WebcastMemberMessage': {
      const member = decodeMemberMessage(new Uint8Array(msg.payload))
      const name = (member.user as any)?.nickname
      if (name) {
        console.log(`\n  🚪 [进场] ${name}`)
        return true
      }
      break
    }
    case 'WebcastSocialMessage': {
      const social = decodeSocialMessage(new Uint8Array(msg.payload))
      const name = (social.user as any)?.nickname
      if (name) {
        console.log(`\n  ➕ [关注] ${name}`)
        return true
      }
      break
    }
    case 'WebcastRoomUserSeqMessage': {
      const seq = decodeRoomUserSeqMessage(new Uint8Array(msg.payload))
      if (seq?.total != null) {
        log('STATS', `在线人数: ${seq.total}`)
        return true
      }
      break
    }
    case 'WebcastRoomStatsMessage': {
      const stats = decodeRoomStatsMessage(new Uint8Array(msg.payload))
      const s = stats as any
      if (s.startTime) {
        log('STATS', `开播时间: ${new Date(s.startTime * 1000).toLocaleString()}`)
      }
      if (s.audienceCount) {
        log('STATS', `累计观众: ${s.audienceCount}, 点赞: ${s.likeCount || 0}, 粉丝: ${s.followCount || 0}`)
      }
      return true
    }
  }
  return false
}

async function main() {
  const webRid = process.argv[2]
  if (!webRid) {
    console.log('用法: npx tsx scripts/test-douyin-ws.ts <直播间web_rid>')
    console.log('例如: npx tsx scripts/test-douyin-ws.ts 715393801498')
    console.log('      (打开 https://live.douyin.com/715393801498 找正在直播的)')
    process.exit(1)
  }

  console.log('╔══════════════════════════════════════════╗')
  console.log('║   抖音直播间 WebSocket + Protobuf 测试    ║')
  console.log('╚══════════════════════════════════════════╝')

  const room = await getRoomInfo(webRid)
  if (!room.isLiving) {
    log('ERROR', '该直播间未开播，请换一个正在直播的房间号')
    process.exit(1)
  }

  log('OK', `主播: ${room.hostName}`)
  log('OK', `标题: ${room.title}`)
  log('OK', `当前观看: ${room.viewerCount}`)

  const signPage = await initSignature()

  const { cursor, internalExt } = await fetchImInfo(room.roomId, room.uniqueId, webRid, room.cookie)

  const signature = await getSignature(signPage, room.roomId, room.uniqueId)
  if (!signature) {
    log('ERROR', '签名获取失败')
    process.exit(1)
  }

  const wsUrl = buildWsUrl(room.roomId, room.uniqueId, cursor, internalExt, signature)
  log('CONNECT', `连接WebSocket...`)
  log('DEBUG', wsUrl.substring(0, 200) + '...')

  const ws = new WebSocket(wsUrl, undefined, {
    headers: room.cookie ? { Cookie: room.cookie } : undefined,
  })
  ws.binaryType = 'arraybuffer'

  let heartbeatTimer: ReturnType<typeof setInterval> | null = null
  let msgCount = 0

  ws.onopen = () => {
    log('CONNECT', '✅ WebSocket 连接成功！')

    heartbeatTimer = setInterval(() => {
      if (ws.readyState === WebSocket.OPEN) {
        try { ws.send(HEARTBEAT_BYTES) } catch {}
      }
    }, 10000)
  }

  ws.onmessage = (ev) => {
    try {
      const uint8 = new Uint8Array(ev.data as ArrayBuffer)
      const frame = decodePushFrame(uint8)
      if (!frame) return

      const payloadType = frame.payloadType

      if (payloadType === 'hb') return

      if (payloadType === 'close') {
        log('WS', '收到关闭帧')
        ws.close()
        return
      }

      if (payloadType !== 'msg') return

      const logId = frame.logId || 0
      let response: any = null
      if (frame.payload && frame.payload.length > 0) {
        try {
          const decompressed = pako.ungzip(frame.payload)
          response = decodeResponse(new Uint8Array(decompressed))
        } catch {}
      }

      if (response?.needAck && response?.internalExt) {
        ws.send(buildAckFrame(typeof logId === 'number' ? logId : Number(logId || 0), response.internalExt))
      }

      if (response?.messages?.length > 0) {
        for (const msg of response.messages) {
          const printed = handleMessage(msg, msgCount++, room.hostName)
          if (!printed && msgCount <= 5) {
            log('WS', `未处理消息类型: ${msg?.method}`)
          }
        }
      }
    } catch (err) {
      log('WS', `消息处理失败: ${err}`)
    }
  }

  ws.onclose = (ev) => {
    log('WS', `❌ 连接关闭 code=${ev.code} reason=${ev.reason || '无'}`)
    if (heartbeatTimer) clearInterval(heartbeatTimer)
  }

  ws.onerror = (ev) => {
    log('WS', `❌ 连接错误: ${ev.message}`)
  }

  await new Promise((_resolve) => {
    process.on('SIGINT', () => {
      if (heartbeatTimer) clearInterval(heartbeatTimer)
      ws.close()
      signPage.context().browser()?.close()
      process.exit(0)
    })
  })
}

main().catch((err) => {
  console.error('测试失败:', err)
  process.exit(1)
})
