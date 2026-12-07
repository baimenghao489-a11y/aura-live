import { type IpcMainEvent, type IpcMainInvokeEvent, app, ipcMain } from 'electron'
import type { IpcChannels } from 'shared/electron-api'
import fs from 'node:fs/promises'
import path from 'node:path'
import { mergeWith } from 'lodash-es'
import { Result } from '@praha/byethrow'
import { AbortError } from '#/errors/AppError'

export { encrypt, decrypt } from './encryption'

// ====== ipc.ts ======
export function typedIpcMainHandle<Channel extends keyof IpcChannels>(
  channel: Channel,
  listener: (
    event: IpcMainInvokeEvent,
    ...args: Parameters<IpcChannels[Channel]>
  ) => ReturnType<IpcChannels[Channel]> | Promise<ReturnType<IpcChannels[Channel]>>,
): void {
  ipcMain.handle(channel as string, listener)
}

export function typedIpcMainOn<Channel extends keyof IpcChannels>(
  channel: Channel,
  listener: (event: IpcMainEvent, ...args: Parameters<IpcChannels[Channel]>) => void,
): void {
  ipcMain.on(channel as string, listener)
}

// ====== common.ts ======
export function randomInt(min: number, max: number): number {
  return Math.floor(Math.random() * (max - min + 1)) + min
}

export async function sleep(ms: number) {
  return new Promise(resolve => setTimeout(resolve, ms))
}

export async function abortableSleep(
  ms: number,
  signal?: AbortSignal,
): Result.ResultAsync<void, Error> {
  function sleepPromise() {
    return new Promise<void>((resolve, reject) => {
      if (signal?.aborted) {
        reject(new AbortError())
        return
      }
      const timer = setTimeout(resolve, ms)
      const onAbort = () => {
        cleanup()
        reject(new AbortError())
      }
      const cleanup = () => {
        clearTimeout(timer)
        signal?.removeEventListener('abort', onAbort)
      }
      signal?.addEventListener('abort', onAbort)
    })
  }
  return Result.try({
    immediate: true,
    try: async () => await sleepPromise(),
    catch: () => new AbortError(),
  })
}

export function isDev() {
  return process.env.NODE_ENV === 'development'
}

export function isMockTest() {
  return process.env.MOCK_TEST === 'true'
}

export function errorMessage(error: unknown) {
  if (error instanceof Error) {
    return error.message
  }
  return String(error)
}

export function insertRandomSpaces(text: string, insertionProbability = 0.2): string {
  if (!text || insertionProbability <= 0) return text
  let maxSpaces = Math.min(50 - text.length, 5)
  if (maxSpaces <= 0) return text
  const probability = Math.min(Math.max(insertionProbability, 0), 0.5)
  const result: string[] = []
  let lastWasSpace = false
  const SPACE_CHAR = ' '
  for (let i = 0; i < text.length; i++) {
    const char = text[i]
    result.push(char)
    if (maxSpaces <= 0) continue
    if (
      !lastWasSpace &&
      char !== SPACE_CHAR &&
      i < text.length - 1 &&
      text[i + 1] !== SPACE_CHAR &&
      Math.random() < probability
    ) {
      const spacesToInsert = Math.min(maxSpaces, Math.random() < 0.9 ? 1 : 2)
      result.push(SPACE_CHAR.repeat(spacesToInsert))
      maxSpaces -= spacesToInsert
      lastWasSpace = true
    } else {
      lastWasSpace = char === SPACE_CHAR
    }
  }
  if (result.length === text.length) {
    const index = randomInt(0, result.length - 1)
    result.splice(index, 0, SPACE_CHAR)
  }
  return result.join('')
}

const VAR_REG = /\{([^}]+)\}/g

export function replaceVariant(msg: string) {
  return msg.replace(VAR_REG, (_match, group) => {
    const options = group.split('/')
    const randomIndex = randomInt(0, options.length - 1)
    return options[randomIndex]
  })
}

function arrayReplaceCustomizer<Value1, Value2>(_objValue: Value1, srcValue: Value2) {
  if (Array.isArray(srcValue)) {
    return srcValue
  }
}

export function mergeWithoutArray<Object1, Object2>(
  objValue: Object1,
  srcValue: Object2,
): Object1 & Object2 {
  return mergeWith({}, objValue, srcValue, arrayReplaceCustomizer)
}

// ====== screenshot.ts ======
async function cleanupScreenshotDir() {
  const screenshotDirPath = path.join(app.getPath('logs'), 'screenshot')
  await fs.mkdir(screenshotDirPath, { recursive: true })
  const files = await fs.readdir(screenshotDirPath)
  if (files.length >= 20) {
    for (const file of files.slice(0, 10)) {
      const filePath = path.join(screenshotDirPath, file)
      await fs.rm(filePath)
    }
  }
}

function getDateString(date: Date) {
  const $ = (num: number) => num.toString().padStart(2, '0')
  return `${date.getFullYear()}-${$(date.getMonth() + 1)}-${$(date.getDate())}T${$(date.getHours())}-${$(date.getMinutes())}-${$(date.getSeconds())}`
}

export async function takeScreenshot(page: import('playwright').Page, taskName: string, accountName?: string) {
  const screenshotPath = path.join(
    app.getPath('logs'),
    'screenshot',
    `${getDateString(new Date())}-${taskName}${accountName ? `-${accountName}` : ''}.png`,
  )
  await cleanupScreenshotDir()
  await page.screenshot({ path: screenshotPath })
}

// ====== mock.ts ======
export function getRandomDouyinLiveMessage(): any {
  const now = Date.now()
  const msg_id = Math.random().toString(36).substring(2, 10)
  const nick_name = ['小红', '大壮', '用户123', '测试用户', '阿猫'][Math.floor(Math.random() * 5)]
  const user_id = Math.floor(Math.random() * 1000000).toString()
  const contentSamples = ['你好主播！', '真好看！', '已下单', '冲鸭', '关注了']
  const types = [
    'comment',
    'room_enter',
    'room_like',
    'live_order',
    'subscribe_merchant_brand_vip',
    'room_follow',
    'ecom_fansclub_participate',
  ] as const
  const msg_type = types[Math.floor(Math.random() * types.length)]
  switch (msg_type) {
    case 'comment':
      return { time: now, msg_type, msg_id, nick_name, content: contentSamples[Math.floor(Math.random() * contentSamples.length)] }
    case 'room_enter':
      return { time: now, msg_type, msg_id, nick_name, user_id }
    case 'room_like':
      return { time: now, msg_type, msg_id, nick_name, user_id }
    case 'subscribe_merchant_brand_vip':
      return { time: now, msg_type, msg_id, nick_name, user_id, content: '开通了品牌会员！' }
    case 'room_follow':
      return { time: now, msg_type, msg_id, nick_name, user_id }
    case 'ecom_fansclub_participate':
      return { time: now, msg_type, msg_id, nick_name, user_id, content: '加入粉丝团' }
    case 'live_order':
      return {
        time: now,
        msg_type,
        msg_id,
        nick_name,
        order_status: (['已下单', '已付款', '未知状态'] as const)[Math.floor(Math.random() * 3)],
        order_ts: Date.now(),
        product_id: `pid_${Math.floor(Math.random() * 10000)}`,
        product_title: ['保温杯', '面膜', '美妆蛋', '手机支架'][Math.floor(Math.random() * 4)],
      }
  }
}

// ====== types.ts ======
export type PromiseReturnType<T> = T extends Promise<infer U> ? U : T

export type RequiredWith<BaseType, Keys extends keyof BaseType> = Required<Pick<BaseType, Keys>> &
  Omit<BaseType, Keys>
