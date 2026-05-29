import { createLogger } from '#/logger'
import { recordingManager } from '#/recording/RecordingManager'
import { recordingDao } from '#/database'
import { IPC_CHANNELS } from 'shared/ipcChannels'
import { typedIpcMainHandle } from '#/utils'

const logger = createLogger('RecordingIPC')

export function registerRecordingIPC(): void {
  typedIpcMainHandle(IPC_CHANNELS.tasks.recording.start, async (_event, targetId, streamUrl, hostName, platform) => {
    logger.info(`IPC: 开始录制 ${targetId} (${hostName || '未知'})`)
    return recordingManager.startRecording(targetId, streamUrl, hostName || '未知', platform || 'douyin')
  })

  typedIpcMainHandle(IPC_CHANNELS.tasks.recording.stop, (_event, targetId) => {
    recordingManager.stopRecording(targetId)
  })

  typedIpcMainHandle(IPC_CHANNELS.tasks.recording.getTasks, () => {
    return recordingManager.getTasks()
  })

  typedIpcMainHandle(IPC_CHANNELS.tasks.recording.getFiles, () => {
    return recordingManager.getFiles()
  })

  typedIpcMainHandle(IPC_CHANNELS.tasks.recording.getConfig, () => {
    return recordingManager.getConfig()
  })

  typedIpcMainHandle(IPC_CHANNELS.tasks.recording.updateConfig, (_event, config) => {
    recordingManager.updateConfig(config)
  })

  typedIpcMainHandle(IPC_CHANNELS.tasks.recording.openFolder, () => {
    recordingManager.openFolder()
  })

  typedIpcMainHandle(IPC_CHANNELS.tasks.recording.deleteFile, async (_event, fileId) => {
    return recordingManager.deleteFile(fileId)
  })

  typedIpcMainHandle(IPC_CHANNELS.recording.getRecordingsByTarget as any, (_event: any, ...args: any[]) => {
    return recordingDao.getRecordingsByTarget(args[0])
  })

  typedIpcMainHandle(IPC_CHANNELS.recording.getRecordingFiles as any, () => {
    return recordingDao.getAllFiles()
  })
}
