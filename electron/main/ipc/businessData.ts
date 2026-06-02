import { Result } from '@praha/byethrow'
import { IPC_CHANNELS } from 'shared/ipcChannels'
import { createLogger } from '#/logger'
import { accountManager } from '#/managers/AccountManager'
import { typedIpcMainHandle } from '#/utils'
import { businessDataManager } from '#/services/BusinessDataService'

const TASK_NAME = '经营数据'

function setupIpcHandlers() {
  typedIpcMainHandle(IPC_CHANNELS.tasks.businessData.start, async (_, accountId: string, platform: string) => {
    const logger = createLogger(`@${accountManager.getAccountName(accountId)}`).scope(TASK_NAME)
    try {
      const sessionResult = accountManager.getSession(accountId)
      if (Result.isFailure(sessionResult)) {
        logger.error('获取账号会话失败')
        return false
      }
      const browserSession = sessionResult.value.getBrowserSession()
      if (!browserSession) {
        logger.error('浏览器会话未连接')
        return false
      }
      return await businessDataManager.start(browserSession, platform as any)
    } catch (error) {
      logger.error('启动经营数据采集失败', error)
      return false
    }
  })

  typedIpcMainHandle(IPC_CHANNELS.tasks.businessData.stop, async () => {
    businessDataManager.stop()
    return true
  })

  typedIpcMainHandle(IPC_CHANNELS.tasks.businessData.getStatus, async () => {
    return businessDataManager.getStatus()
  })
}

export function setupBusinessDataIpcHandlers() {
  setupIpcHandlers()
}
