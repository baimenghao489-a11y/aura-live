import { app, BrowserWindow, dialog, shell } from 'electron'
import fs from 'node:fs'
import path from 'node:path'
import { IPC_CHANNELS } from 'shared/ipcChannels'
import { accountManager } from '#/managers/AccountManager'
import { providerService } from '#/services/ProviderService'
import { monitorManager } from '#/monitor/MonitorManager'
import { contentMonitorManager } from '#/monitor/ContentMonitorManager'
import { videoServer } from '#/services/VideoServer'
import { detectActualFormat } from '#/services/FFmpegService'
import { typedIpcMainHandle } from '#/utils'
import { createLogger } from '#/logger'

const logger = createLogger('app-ipc')

function getConfigPath(): string {
  return path.join(app.getPath('userData'), 'monitor-config.json')
}

const DEFAULT_MONITOR_CONFIG: MonitorConfig = {
  liveCheckInterval: 30,
  contentCheckInterval: 3600,
}

function setupIpcHandlers() {
  typedIpcMainHandle(IPC_CHANNELS.chrome.toggleDevTools, event => {
    const win = BrowserWindow.fromWebContents(event.sender)
    if (win) {
      if (win.webContents.isDevToolsOpened()) {
        win.webContents.closeDevTools()
      } else {
        win.webContents.openDevTools()
      }
    }
  })

  typedIpcMainHandle(IPC_CHANNELS.app.openLogFolder, () => {
    shell.openPath(app.getPath('logs'))
  })

  typedIpcMainHandle(IPC_CHANNELS.app.openExternal, (_, url: string) => {
    shell.openExternal(url)
  })

  typedIpcMainHandle(IPC_CHANNELS.app.getMediaUrl, (_, filePath: string) => {
    // Use the local HTTP video server for reliable streaming with Range support
    // Also detect the actual file format (many .mp4 files are actually FLV)
    const url = videoServer.pathToUrl(filePath)
    const ext = path.extname(filePath).toLowerCase().slice(1)
    const actualFormat = detectActualFormat(filePath, ext)
    return { url, format: actualFormat }
  })

  typedIpcMainHandle(IPC_CHANNELS.app.getProviders, () => {
    return providerService.providers
  })

  typedIpcMainHandle(IPC_CHANNELS.app.getProvidersContent, async () => {
    return providerService.getContent()
  })

  typedIpcMainHandle(IPC_CHANNELS.app.saveProvidersContent, async (_event, content: string) => {
    await providerService.saveContent(content)
    return { success: true }
  })

  typedIpcMainHandle(IPC_CHANNELS.app.refreshProvidersFromCDN, async () => {
    await providerService.refreshFromCDN()
    return { success: true }
  })

  typedIpcMainHandle(IPC_CHANNELS.account.switch, (_, { account }) => {
    accountManager.setAccountName(account.id, account.name)
  })

  typedIpcMainHandle(IPC_CHANNELS.app.saveFileDialog, async (_, { defaultName, content }) => {
    const win = BrowserWindow.getFocusedWindow()
    if (!win) return { success: false }

    const result = await dialog.showSaveDialog(win, {
      defaultPath: defaultName,
      filters: [
        { name: 'Markdown', extensions: ['md'] },
        { name: '文本文件', extensions: ['txt'] },
        { name: '所有文件', extensions: ['*'] },
      ],
    })

    if (result.canceled || !result.filePath) return { success: false }

    try {
      fs.writeFileSync(result.filePath, content, 'utf-8')
      return { success: true, filePath: result.filePath }
    } catch {
      return { success: false }
    }
  })

  typedIpcMainHandle(IPC_CHANNELS.app.saveMonitorConfig, async (_, config: MonitorConfig) => {
    try {
      const configPath = getConfigPath()
      fs.writeFileSync(configPath, JSON.stringify(config, null, 2), 'utf-8')
      logger.info(`监控配置已保存: live=${config.liveCheckInterval}s, content=${config.contentCheckInterval}s`)

      // Apply new live check interval to all running monitors immediately
      if (config.liveCheckInterval >= 5) {
        monitorManager.updateAllIntervals(config.liveCheckInterval)
      }
      // Apply new content check interval to all running content monitors immediately
      if (config.contentCheckInterval >= 60) {
        contentMonitorManager.updateAllIntervals(config.contentCheckInterval)
      }
    } catch (err) {
      logger.error('保存监控配置失败', err)
      throw err
    }
  })

  typedIpcMainHandle(IPC_CHANNELS.app.loadMonitorConfig, async () => {
    try {
      const configPath = getConfigPath()
      if (!fs.existsSync(configPath)) {
        return null
      }
      const raw = JSON.parse(fs.readFileSync(configPath, 'utf-8'))
      return { ...DEFAULT_MONITOR_CONFIG, ...raw }
    } catch (err) {
      logger.warn('加载监控配置失败', err)
      return null
    }
  })
}

export function setupAppIpcHandlers() {
  setupIpcHandlers()
}
