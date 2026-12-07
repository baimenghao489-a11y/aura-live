import { IPC_CHANNELS } from 'shared/ipcChannels'
import { douyinCookieManager } from '#/monitor/DouyinCookieManager'
import { douyinCookieLoginService } from '#/monitor/DouyinCookieLoginService'
import { typedIpcMainHandle } from '#/utils'

export function registerDouyinCookieIPC(): void {
  typedIpcMainHandle(IPC_CHANNELS.douyinCookie.get, () => {
    return douyinCookieManager.getInfo()
  })

  typedIpcMainHandle(IPC_CHANNELS.douyinCookie.set, async (_event, cookie: string) => {
    await douyinCookieLoginService.saveCookie(cookie)
    return true
  })
}
