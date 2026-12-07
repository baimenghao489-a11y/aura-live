import { EventEmitter } from 'node:events'
import WebSocket from 'ws'
import axios from 'axios'
import pako from 'pako'
import crypto from 'node:crypto'
import { createLogger } from '#/logger'
import { douyinCookieManager } from '#/monitor/DouyinCookieManager'
import { decodePushFrame, decodeResponse, decodeChatMessage, decodeGiftMessage, decodeLikeMessage, decodeMemberMessage, decodeSocialMessage, decodeRoomUserSeqMessage, decodeRoomStatsMessage, decodeRoomRankMessage } from './model'
import { getSignature } from './SignatureService'

const logger = createLogger('DouyinLiveWS')

const VERSION = '1.0.15'
const BASE_WS_URL = 'wss://webcast5-ws-web-lf.douyin.com/webcast/im/push/v2/'

const USER_AGENT = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/134.0.0.0 Safari/537.36'

const HEARTBEAT_BYTES = new Uint8Array([0x3A, 0x02, 0x68, 0x62])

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
  const typeBytes = [0x61, 0x63, 0x6B] // "ack"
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

function makeUrlParams(params: Record<string, string | number | boolean>): string {
  const parts: string[] = []
  for (const [k, v] of Object.entries(params)) {
    if (v !== undefined && v !== null && v !== '') {
      parts.push(`${encodeURIComponent(k)}=${encodeURIComponent(String(v))}`)
    }
  }
  return parts.join('&')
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
  const chars = '0123456789'
  let result = ''
  for (let i = 0; i < 19; i++) {
    result += chars.charAt(Math.floor(Math.random() * chars.length))
  }
  return result
}

export interface WSChatMessage {
  type: 'chat'
  user: { id?: string; name?: string; avatar?: string }
  content: string
  timestamp: number
}

export interface WSGiftMessage {
  type: 'gift'
  user: { id?: string; name?: string; avatar?: string }
  giftName: string
  giftCount: number
  giftPrice: number
  repeatEnd: number
  timestamp: number
}

export interface WSLikeMessage {
  type: 'like'
  user: { id?: string; name?: string; avatar?: string }
  count: number
  timestamp: number
}

export interface WSWelcomeMessage {
  type: 'welcome'
  user: { id?: string; name?: string; avatar?: string }
  timestamp: number
}

export interface WSFollowMessage {
  type: 'follow'
  user: { id?: string; name?: string; avatar?: string }
  timestamp: number
}

export interface WSRoomStats {
  type: 'room_stats'
  audienceCount?: number
  likeCount?: number
  totalUserCount?: number
  followCount?: number
  startTime?: number
  timestamp: number
}

export type WSMessageEvent = WSChatMessage | WSGiftMessage | WSLikeMessage | WSWelcomeMessage | WSFollowMessage | WSRoomStats

export interface DouyinLiveWSOptions {
  roomId: string
  uniqueId: string
  roomNum?: string
  cookie?: string
}

export class DouyinLiveWS extends EventEmitter {
  private roomId: string
  private uniqueId: string
  private roomNum: string
  private ws: WebSocket | null = null
  private pingTimer: ReturnType<typeof setInterval> | null = null
  private closed = false
  private reconnectCount = 0
  private maxReconnectCount = 3
  private cursor = ''
  private internalExt = ''
  private firstCursor = ''
  private options: DouyinLiveWSOptions

  constructor(opts: DouyinLiveWSOptions) {
    super()
    this.options = opts
    this.roomId = opts.roomId
    this.uniqueId = opts.uniqueId || generateUniqueId()
    this.roomNum = opts.roomNum || ''
  }

  get isConnected(): boolean {
    return this.ws?.readyState === WebSocket.OPEN
  }

  async connect(): Promise<void> {
    if (this.isConnected) return
    this.closed = false

    try {
      logger.info(`连接WS直播间 [${this.roomNum || this.roomId}]`)

      await this.fetchImInfo()

      const cookie = this.options.cookie || douyinCookieManager.getCookie()

      const params: Record<string, string | number | boolean> = {
        aid: 6383,
        app_name: 'douyin_web',
        browser_language: 'zh-CN',
        browser_name: 'Mozilla',
        browser_online: true,
        browser_platform: 'Win32',
        browser_version: '5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/134.0.0.0 Safari/537.36',
        compress: 'gzip',
        cursor: this.cursor,
        device_platform: 'web',
        did_rule: 3,
        host: 'https://live.douyin.com',
        identity: 'audience',
        im_path: '/webcast/im/fetch/',
        internal_ext: this.internalExt,
        live_id: 1,
        live_reason: '',
        need_persist_msg_count: 15,
        room_id: this.roomId,
        screen_height: 1080,
        screen_width: 1920,
        signature: '',
        support_wrds: 1,
        tz_name: 'Asia/Shanghai',
        user_unique_id: this.uniqueId,
        version_code: 180800,
        webcast_sdk_version: VERSION,
      }

      let sig = await getSignature(this.roomId, this.uniqueId)
      if (!sig) {
        logger.info('签名未就绪，等待5秒后重试...')
        await new Promise(r => setTimeout(r, 5000))
        sig = await getSignature(this.roomId, this.uniqueId)
      }
      if (sig) {
        params.signature = sig
        logger.debug(`签名获取成功, length=${sig.length}`)
      } else {
        logger.warn('签名获取失败，将尝试无签名连接')
      }

      const url = `${BASE_WS_URL}?${makeUrlParams(params)}`
      logger.debug(`WS URL: ${url.substring(0, 150)}...`)

      this.ws = new WebSocket(url, undefined, {
        headers: cookie ? { Cookie: cookie } : undefined,
      })
      this.ws.binaryType = 'arraybuffer'

      this.ws.onopen = () => {
        logger.success(`WS连接成功 [${this.roomNum || this.roomId}]`)
        this.reconnectCount = 0
        this.emit('connected')
        this.startHeartbeat()
      }

      this.ws.onmessage = (ev: WebSocket.MessageEvent) => {
        this.handleMessage(ev.data as ArrayBuffer)
      }

      this.ws.onclose = (ev: WebSocket.CloseEvent) => {
        logger.warn(`WS关闭 [${this.roomNum || this.roomId}]: code=${ev.code}`)
        this.stopHeartbeat()
        this.emit('disconnected', ev.code)
        if (!this.closed && this.reconnectCount < this.maxReconnectCount) {
          this.reconnect()
        }
      }

      this.ws.onerror = (ev: WebSocket.ErrorEvent) => {
        logger.error(`WS错误 [${this.roomNum || this.roomId}]: ${ev.message}`)
      }
    } catch (err) {
      logger.error(`WS连接失败:`, err)
      if (!this.closed && this.reconnectCount < this.maxReconnectCount) {
        this.reconnect()
      }
    }
  }

  private async fetchImInfo() {
    try {
      const cookie = this.options.cookie || douyinCookieManager.getCookie()
      const msToken = generateMsToken(184)
      const { getAbogus } = await import('./abogus.js')

      const params: Record<string, any> = {
        aid: 6383,
        app_name: 'douyin_web',
        browser_language: 'zh-CN',
        browser_name: 'Mozilla',
        browser_online: true,
        browser_platform: 'Win32',
        browser_version: '5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/134.0.0.0 Safari/537.36',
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
        room_id: this.roomId,
        screen_height: 1080,
        screen_width: 1920,
        support_wrds: 1,
        tz_name: 'Asia/Shanghai',
        user_unique_id: this.uniqueId,
        version_code: 180800,
        msToken,
      }

      const paramStr = makeUrlParams({
        ...params,
        live_pc: this.roomId,
      })

      const aBogus = getAbogus(paramStr, USER_AGENT)
      params.live_pc = this.roomId
      params.a_bogus = aBogus

      const url = `https://live.douyin.com/webcast/im/fetch/?${makeUrlParams(params)}`
      logger.debug(`获取 im/fetch 信息...`)

      const res = await axios.get(url, {
        headers: {
          Cookie: cookie || '',
          'User-Agent': USER_AGENT,
          Referer: `https://live.douyin.com/${this.roomNum || this.roomId}`,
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
          logger.warn(`im/fetch 返回JSON: status_code=${json.status_code}`, json.data?.message || '')
          this.cursor = `r-${this.roomId}_d-1_u-1_fh-0_t-${Date.now()}`
          this.internalExt = `internal_src:dim|wss_push_room_id:${this.roomId}|wss_push_did:${this.uniqueId}|first_req_ms:${Date.now()}|fetch_time:${Date.now()}|seq:1|wss_info:0-${Date.now()}-0-0|wrds_v:0`
          return
        }
      } catch {}

      const decoded = decodeResponse(data)
      this.cursor = decoded.cursor || ''
      this.firstCursor = decoded.cursor || ''
      this.internalExt = decoded.internalExt || ''
      logger.debug(`im/fetch 成功: cursor=${this.cursor.substring(0, 30)}...`)
    } catch (err) {
      logger.warn(`im/fetch 失败:`, err instanceof Error ? err.message : String(err))
      const now = Date.now()
      this.cursor = `r-${this.roomId}_d-1_u-1_fh-0_t-${now}`
      this.internalExt = `internal_src:dim|wss_push_room_id:${this.roomId}|wss_push_did:${this.uniqueId}|first_req_ms:${now}|fetch_time:${now}|seq:1|wss_info:0-${now}-0-0|wrds_v:0`
    }
  }

  private handleMessage(data: ArrayBuffer) {
    try {
      const uint8 = new Uint8Array(data)
      const frame = decodePushFrame(uint8)

      if (!frame) return

      const payloadType = frame.payloadType

      if (payloadType === 'hb') return

      if (payloadType === 'close') {
        logger.info(`WS收到关闭帧`)
        this.close()
        return
      }

      if (payloadType !== 'msg') return

      let response: any
      if (frame.payload && frame.payload.length > 0) {
        try {
          const decompressed = pako.ungzip(frame.payload)
          response = decodeResponse(new Uint8Array(decompressed))
        } catch {
          response = null
        }
      }

      if (!response || !response.messages || response.messages.length === 0) {
        if (response?.needAck && response?.internalExt) {
          const id = frame.logId || 0
          this.sendAck(typeof id === 'number' ? id : Number(id || 0), response.internalExt)
        }
        return
      }

      if (response.needAck && response.internalExt) {
        const id = frame.logId || 0
        this.sendAck(typeof id === 'number' ? id : Number(id || 0), response.internalExt)
      }

      this.cursor = response.cursor || this.cursor
      this.internalExt = response.internalExt || this.internalExt

      for (const msg of response.messages) {
        this.handleMessageType(msg)
      }
    } catch (err) {
      logger.error('消息解码失败:', err)
    }
  }

  private msgCount = 0

  private handleMessageType(msg: any) {
    try {
      const method = msg?.method || ''
      if (!method || !msg.payload) return

      if (this.msgCount < 5) {
        logger.debug(`WS消息 [${this.roomNum || this.roomId}]: ${method}`)
      }
      this.msgCount++

      switch (method) {
        case 'WebcastChatMessage': {
          const chat = decodeChatMessage(new Uint8Array(msg.payload))
          if (chat?.user) {
            this.emit('message', {
              type: 'chat',
              user: {
                id: (chat.user as any).id_str || chat.user.id?.toString() || '',
                name: chat.user.nickname || '',
                avatar: chat.user.avatarThumb?.urlList?.[0] || '',
              },
              content: chat.content || '',
              timestamp: Date.now(),
            } as WSChatMessage)
          }
          break
        }
        case 'WebcastGiftMessage': {
          const gift = decodeGiftMessage(new Uint8Array(msg.payload))
          if (gift?.user) {
            this.emit('message', {
              type: 'gift',
              user: {
                id: (gift.user as any).id_str || gift.user.id?.toString() || '',
                name: gift.user.nickname || '',
                avatar: gift.user.avatarThumb?.urlList?.[0] || '',
              },
              giftName: gift.gift?.name || '',
              giftCount: gift.repeatCount || 1,
              giftPrice: gift.gift?.diamondCount || 0,
              repeatEnd: gift.repeatEnd || 0,
              timestamp: Date.now(),
            } as WSGiftMessage)
          }
          break
        }
        case 'WebcastLikeMessage': {
          const like = decodeLikeMessage(new Uint8Array(msg.payload))
          if (like?.user) {
            this.emit('message', {
              type: 'like',
              user: {
                id: (like.user as any).id_str || like.user.id?.toString() || '',
                name: like.user.nickname || '',
                avatar: like.user.avatarThumb?.urlList?.[0] || '',
              },
              count: like.count || 0,
              timestamp: Date.now(),
            } as WSLikeMessage)
          }
          break
        }
        case 'WebcastMemberMessage': {
          const member = decodeMemberMessage(new Uint8Array(msg.payload))
          if (member?.user) {
            this.emit('message', {
              type: 'welcome',
              user: {
                id: (member.user as any).id_str || member.user.id?.toString() || '',
                name: member.user.nickname || '',
                avatar: member.user.avatarThumb?.urlList?.[0] || '',
              },
              timestamp: Date.now(),
            } as WSWelcomeMessage)
          }
          break
        }
        case 'WebcastSocialMessage': {
          const social = decodeSocialMessage(new Uint8Array(msg.payload))
          if (social?.user) {
            this.emit('message', {
              type: 'follow',
              user: {
                id: (social.user as any).id_str || social.user.id?.toString() || '',
                name: social.user.nickname || '',
                avatar: social.user.avatarThumb?.urlList?.[0] || '',
              },
              timestamp: Date.now(),
            } as WSFollowMessage)
          }
          break
        }
        case 'WebcastRoomUserSeqMessage': {
          const seq = decodeRoomUserSeqMessage(new Uint8Array(msg.payload))
          if (seq) {
            this.emit('room_stats', {
              type: 'room_stats',
              audienceCount: Number(seq.total) || 0,
              timestamp: Date.now(),
            } as WSRoomStats)
          }
          break
        }
        case 'WebcastRoomStatsMessage': {
          const stats = decodeRoomStatsMessage(new Uint8Array(msg.payload))
          if (stats) {
            const s = stats as any
            const roomStats: WSRoomStats = {
              type: 'room_stats',
              audienceCount: Number(s.total) || 0,
              likeCount: Number(s.displayValue) || 0,
              totalUserCount: Number(s.displayVersion) || 0,
              followCount: 0,
              timestamp: Date.now(),
            }
            if (s.startTime) {
              roomStats.startTime = s.startTime * 1000
            }
            this.emit('message', roomStats)
          }
          break
        }
        case 'WebcastRoomRankMessage': {
          const rank = decodeRoomRankMessage(new Uint8Array(msg.payload))
          if (rank) {
            this.emit('rank', rank)
          }
          break
        }
        default:
          break
      }
    } catch (err) {
      logger.debug(`消息解析失败 [${msg?.method}]:`, err)
    }
  }

  private sendAck(logId: number, internalExt: string) {
    if (!this.ws || this.ws.readyState !== WebSocket.OPEN) return
    try {
      this.ws.send(buildAckFrame(logId, internalExt))
    } catch {}
  }

  private startHeartbeat() {
    this.stopHeartbeat()
    this.pingTimer = setInterval(() => {
      if (this.ws?.readyState === WebSocket.OPEN) {
        try {
          this.ws.send(HEARTBEAT_BYTES)
        } catch {}
      }
    }, 10000)
  }

  private stopHeartbeat() {
    if (this.pingTimer) {
      clearInterval(this.pingTimer)
      this.pingTimer = null
    }
  }

  private async reconnect() {
    if (this.closed) return
    this.reconnectCount++
    const delay = Math.min(this.reconnectCount * 3000, 10000)
    logger.info(`WS重连 [${this.roomNum || this.roomId}]: 第${this.reconnectCount}次 (${delay}ms后)`)
    this.emit('reconnecting', this.reconnectCount)
    await new Promise(r => setTimeout(r, delay))
    if (!this.closed) {
      await this.connect()
    }
  }

  close() {
    this.closed = true
    this.stopHeartbeat()
    if (this.ws) {
      this.ws.close(1000)
      this.ws = null
    }
    this.emit('closed')
  }
}
