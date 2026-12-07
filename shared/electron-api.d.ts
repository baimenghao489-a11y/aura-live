import type { LogMessage } from 'electron-log'
import type { ProgressInfo, UpdateDownloadedEvent } from 'electron-updater'
import { IPC_CHANNELS } from './ipcChannels'

export interface IpcChannels {
  // LiveControl
  [IPC_CHANNELS.tasks.liveControl.connect]: (params: {
    chromePath?: string
    headless?: boolean
    storageState?: string
    platform: LiveControlPlatform
    account: Account
  }) => boolean
  [IPC_CHANNELS.tasks.liveControl.disconnect]: (accountId: string) => boolean
  [IPC_CHANNELS.tasks.liveControl.disconnectedEvent]: (id: string) => void
  [IPC_CHANNELS.tasks.liveControl.notifyAccountName]: (
    params:
      | {
          ok: true
          accountId: string
          accountName: string | null
        }
      | { ok: false },
  ) => void

  // AutoMessage
  [IPC_CHANNELS.tasks.autoMessage.start]: (accountId: string, config: AutoCommentConfig) => boolean
  [IPC_CHANNELS.tasks.autoMessage.stop]: (accountId: string) => boolean
  [IPC_CHANNELS.tasks.autoMessage.stoppedEvent]: (id: string) => void
  [IPC_CHANNELS.tasks.autoMessage.sendBatchMessages]: (
    accountId: string,
    messages: string[],
    count: number,
  ) => boolean
  [IPC_CHANNELS.tasks.autoMessage.updateConfig]: (
    accountId: string,
    config: Parital<AutoCommentConfig>,
  ) => void

  // AutoPopup
  [IPC_CHANNELS.tasks.autoPopUp.start]: (accountId: string, config: AutoPopupConfig) => boolean
  [IPC_CHANNELS.tasks.autoPopUp.stop]: (accountId: string) => boolean
  [IPC_CHANNELS.tasks.autoPopUp.stoppedEvent]: (id: string) => void
  [IPC_CHANNELS.tasks.autoPopUp.updateConfig]: (
    accountId: string,
    config: Parital<AutoPopupConfig>,
  ) => void
  [IPC_CHANNELS.tasks.autoPopUp.registerShortcuts]: (
    accountId: string,
    shortcuts: { accelerator: string; goodsIds: number[] }[],
  ) => void
  [IPC_CHANNELS.tasks.autoPopUp.unregisterShortcuts]: () => void

  // AutoReply
  [IPC_CHANNELS.tasks.autoReply.startCommentListener]: (
    accountId: string,
    config: CommentListenerConfig,
  ) => boolean
  [IPC_CHANNELS.tasks.autoReply.stopCommentListener]: (accountId: string) => void
  [IPC_CHANNELS.tasks.autoReply.sendReply]: (accountId: string, replyContent: string) => void
  [IPC_CHANNELS.tasks.autoReply.listenerStopped]: (accountId: string) => void
  [IPC_CHANNELS.tasks.autoReply.showComment]: (data: {
    comment: LiveMessage
    accountId: string
  }) => void

  // AIChat
  [IPC_CHANNELS.tasks.aiChat.normalChat]: (params: {
    messages: AIChatMessage[]
    provider: string
    model: string
    apiKey: string
    customBaseURL?: string
  }) => string | null
  [IPC_CHANNELS.tasks.aiChat.testApiKey]: (params: {
    apiKey: string
    provider: string
    customBaseURL?: string
  }) => { success: boolean; models?: string[]; error?: string }
  [IPC_CHANNELS.tasks.aiChat.chat]: (params: {
    messages: AIChatMessage[]
    provider: string
    model: string
    apiKey: string
    customBaseURL?: string
  }) => void
  [IPC_CHANNELS.tasks.aiChat.stream]: (
    data:
      | {
          chunk: string
          type: 'content' | 'reasoning'
        }
      | { done: boolean },
  ) => void
  [IPC_CHANNELS.tasks.aiChat.error]: (data: { error: string }) => void

  // 视频号上墙
  [IPC_CHANNELS.tasks.pinComment]: (params: { accountId: string; content: string }) => void

  // 一键发红包
  [IPC_CHANNELS.tasks.redPacket.send]: (accountId: string, duration: string) => boolean

  // 经营数据采集
  [IPC_CHANNELS.tasks.businessData.start]: (accountId: string, platform: string) => boolean
  [IPC_CHANNELS.tasks.businessData.stop]: () => boolean
  [IPC_CHANNELS.tasks.businessData.getStatus]: () => {
    running: boolean
    platform: string | null
    startedAt: number | null
    roomId: string | null
    roomName: string | null
  }
  [IPC_CHANNELS.tasks.businessData.dataUpdate]: (data: any) => void

  // 直播监控
  [IPC_CHANNELS.tasks.monitor.addTarget]: (target: LiveMonitorTarget) => { ok: boolean; error?: string }
  [IPC_CHANNELS.tasks.monitor.removeTarget]: (targetId: string) => void
  [IPC_CHANNELS.tasks.monitor.updateTarget]: (targetId: string, updates: Partial<LiveMonitorTarget>) => { ok: boolean; error?: string }
  [IPC_CHANNELS.tasks.monitor.getTargets]: () => { targets: LiveMonitorTarget[]; monitoringIds: string[] }
  [IPC_CHANNELS.tasks.monitor.startMonitor]: (targetId: string) => { ok: boolean; error?: string }
  [IPC_CHANNELS.tasks.monitor.stopMonitor]: (targetId: string) => { ok: boolean }
  [IPC_CHANNELS.tasks.monitor.getStatus]: (targetId: string) => LiveMonitorEvent | null
  [IPC_CHANNELS.tasks.monitor.getHistory]: (targetId?: string) => MonitorHistoryRecord[]
  [IPC_CHANNELS.tasks.monitor.getRoomData]: (targetId?: string) => LiveRoomData[]
  [IPC_CHANNELS.tasks.monitor.updateHistoryLiveStats]: (historyId: string, stats: {
    tradeStats?: LiveTradeStats
    trafficStats?: LiveTrafficStats
    conversionStats?: LiveConversionStats
    paidTrafficStats?: LivePaidTrafficStats
  }) => boolean
  [IPC_CHANNELS.tasks.monitor.exportExcel]: (params: { historyId: string }) => Promise<{ success: boolean; filePath?: string; error?: string }>
  [IPC_CHANNELS.tasks.monitor.compassRealtimeData]: (data: {
    targetId?: string
    trafficStats?: LiveTrafficStats
    conversionStats?: LiveConversionStats
  }) => void
  [IPC_CHANNELS.tasks.monitor.monitorEvent]: (event: LiveMonitorEvent) => void
  [IPC_CHANNELS.tasks.monitor.wsEvent]: (event: WSRealtimeEvent) => void

  // 直播录制
  [IPC_CHANNELS.tasks.recording.start]: (targetId: string, streamUrl: string, hostName?: string, platform?: MonitorPlatform) => Promise<boolean>
  [IPC_CHANNELS.tasks.recording.stop]: (targetId: string) => void
  [IPC_CHANNELS.tasks.recording.getTasks]: () => RecordingTask[]
  [IPC_CHANNELS.tasks.recording.getFiles]: () => RecordingFile[]
  [IPC_CHANNELS.tasks.recording.getConfig]: () => RecordingConfig
  [IPC_CHANNELS.tasks.recording.updateConfig]: (config: Partial<RecordingConfig>) => void
  [IPC_CHANNELS.tasks.recording.openFolder]: () => void
  [IPC_CHANNELS.tasks.recording.deleteFile]: (fileId: string) => void
  [IPC_CHANNELS.tasks.recording.taskStatus]: (task: RecordingTask) => void
  [IPC_CHANNELS.tasks.recording.getTranscription]: (fileId: string) => { transcription: WhisperResult | null; progress: TranscriptionProgress | null }
  [IPC_CHANNELS.tasks.recording.startTranscription]: (fileId: string) => { success: boolean; error?: string }
  [IPC_CHANNELS.tasks.recording.getTranscriptionProgress]: (fileId: string) => TranscriptionProgress | null
  [IPC_CHANNELS.tasks.recording.syncFiles]: () => { synced: boolean; imported: number }

  // 直播回顾
  [IPC_CHANNELS.tasks.review.generate]: (params: { historyId: string; aiConfig: { apiKey: string; provider: string; model: string; customBaseURL?: string } }) => Promise<{ success: boolean; review?: any; error?: string }>
  [IPC_CHANNELS.tasks.review.getReview]: (params: { historyId: string }) => any
  [IPC_CHANNELS.tasks.review.getReviewById]: (reviewId: string) => any
  [IPC_CHANNELS.tasks.review.getReviewsByTarget]: (params: { targetId: string }) => any[]

  // 视频分析任务
  [IPC_CHANNELS.tasks.videoTask.create]: (params: { recordingId: string; fileId?: string; historyId?: string; targetId?: string; mode: 'data_only' | 'video_full' }) => any
  [IPC_CHANNELS.tasks.videoTask.getAll]: () => any[]
  [IPC_CHANNELS.tasks.videoTask.getByRecordingId]: (recordingId: string) => any[]
  [IPC_CHANNELS.tasks.videoTask.getByHistoryId]: (historyId: string) => any[]
  [IPC_CHANNELS.tasks.videoTask.getByFileId]: (fileId: string) => any[]
  [IPC_CHANNELS.tasks.videoTask.delete]: (taskId: string) => boolean
  [IPC_CHANNELS.tasks.videoTask.taskStatus]: (task: any) => void

  // 视频切片
  [IPC_CHANNELS.tasks.clip.generate]: (input: { recordingFileId: string; historyId?: string; highlightMoments?: any[] }) => Promise<{ success: boolean; clips?: any[]; error?: string }>
  [IPC_CHANNELS.tasks.clip.batchGenerate]: (input: { recordingFileId: string; historyId?: string }) => Promise<{ success: boolean; clips?: any[]; error?: string }>
  [IPC_CHANNELS.tasks.clip.getClips]: () => any[]
  [IPC_CHANNELS.tasks.clip.getClipById]: (clipId: string) => any | null
  [IPC_CHANNELS.tasks.clip.getClipsByRecordingFileId]: (recordingFileId: string) => any[]
  [IPC_CHANNELS.tasks.clip.getClipsByHistoryId]: (historyId: string) => any[]
  [IPC_CHANNELS.tasks.clip.updateClip]: (clipId: string, updates: { aiTitle?: string; aiDescription?: string; aiTags?: string; coverPath?: string }) => boolean
  [IPC_CHANNELS.tasks.clip.deleteClip]: (clipId: string) => boolean
  [IPC_CHANNELS.tasks.clip.regenerateTitle]: (clipId: string) => Promise<{ success: boolean; title?: string; description?: string; tags?: string[]; error?: string }>

  // 热门直播间发现
  [IPC_CHANNELS.tasks.monitor.discoverHot]: (platform?: string) => Promise<any[]>

  // 通知推送
  [IPC_CHANNELS.tasks.notifier.send]: (params: { payload: any }) => any[]
  [IPC_CHANNELS.tasks.notifier.test]: (params: { channelId: string }) => any
  [IPC_CHANNELS.tasks.notifier.testAll]: () => any[]
  [IPC_CHANNELS.tasks.notifier.getChannels]: () => any[]
  [IPC_CHANNELS.tasks.notifier.addChannel]: (params: { name: string; channelType: string; config: Record<string, string> }) => any
  [IPC_CHANNELS.tasks.notifier.updateChannel]: (params: { id: string; updates: Record<string, unknown> }) => boolean
  [IPC_CHANNELS.tasks.notifier.deleteChannel]: (params: { id: string }) => boolean
  [IPC_CHANNELS.tasks.notifier.getChannelTypes]: () => any[]

  // 内容监测
  [IPC_CHANNELS.tasks.contentMonitor.getTargets]: () => any[]
  [IPC_CHANNELS.tasks.contentMonitor.getTargetById]: (params: { id: string }) => any
  [IPC_CHANNELS.tasks.contentMonitor.addTarget]: (params: { platform: string; authorId: string; authorName: string; avatarUrl?: string; homeUrl?: string; checkIntervalSeconds?: number }) => any
  [IPC_CHANNELS.tasks.contentMonitor.updateTarget]: (params: { id: string; updates: Record<string, unknown> }) => boolean
  [IPC_CHANNELS.tasks.contentMonitor.deleteTarget]: (params: { id: string }) => boolean
  [IPC_CHANNELS.tasks.contentMonitor.getRecords]: (params: { targetId: string; limit?: number; offset?: number }) => any[]
  [IPC_CHANNELS.tasks.contentMonitor.getRecordCount]: (params: { targetId: string }) => number
  [IPC_CHANNELS.tasks.contentMonitor.downloadRecord]: (params: { recordId: string; awemeId: string; authorName: string; title?: string }) => { success: boolean; filePath?: string }
  [IPC_CHANNELS.tasks.contentMonitor.downloadProgress]: (progress: { recordId: string; received: number; total: number; percent: number }) => void
  [IPC_CHANNELS.tasks.contentMonitor.openFolder]: (params: { filePath: string }) => void
  [IPC_CHANNELS.tasks.contentMonitor.startVideoAnalysis]: (params: { awemeId: string; authorName: string; targetId: string; title?: string }) => Promise<{ success: boolean; task?: any; error?: string }>
  [IPC_CHANNELS.tasks.contentMonitor.transcribeVideoContent]: (params: { awemeId: string; authorName: string; targetId: string; title?: string; filePath?: string }) => Promise<{ success: boolean; segments?: Array<{ startMs: number; endMs: number; text: string }>; fullText?: string; error?: string }>
  [IPC_CHANNELS.tasks.contentMonitor.analyzeVideoContent]: (params: { awemeId: string; targetId: string; title?: string; authorName?: string }) => Promise<{ success: boolean; reviewId?: string; error?: string }>

  // Updater
  [IPC_CHANNELS.updater.checkUpdate]: () => Promise<
    { latestVersion: string; currentVersion: string; releaseNote?: string } | undefined
  >
  [IPC_CHANNELS.updater.startDownload]: (source: string) => void
  [IPC_CHANNELS.updater.quitAndInstall]: () => void
  [IPC_CHANNELS.updater.updateAvailable]: (info: VersionInfo) => void
  [IPC_CHANNELS.updater.updateError]: (error: ErrorType) => void
  [IPC_CHANNELS.updater.downloadProgress]: (progress: ProgressInfo) => void
  [IPC_CHANNELS.updater.updateDownloaded]: (event?: UpdateDownloadedEvent) => void

  // Chrome
  [IPC_CHANNELS.chrome.selectPath]: () => string | null
  [IPC_CHANNELS.chrome.getPath]: (edge?: boolean) => string | null
  [IPC_CHANNELS.chrome.toggleDevTools]: () => void
  [IPC_CHANNELS.chrome.setPath]: (path: string) => void
  [IPC_CHANNELS.chrome.saveState]: (accountId: string, state: string) => void

  // 抖音 Cookie
  [IPC_CHANNELS.douyinCookie.get]: () => { cookie: string; updatedAt: number | null; exists: boolean }
  [IPC_CHANNELS.douyinCookie.set]: (cookie: string) => boolean

  // App
  [IPC_CHANNELS.app.openLogFolder]: () => void
  [IPC_CHANNELS.app.openExternal]: (url: string) => void
  [IPC_CHANNELS.app.getMediaUrl]: (filePath: string) => { url: string; format: string }
  [IPC_CHANNELS.app.notifyUpdate]: (arg: {
    currentVersion: string
    latestVersion: string
    releaseNote?: string
  }) => void
  [IPC_CHANNELS.app.getProviders]: () => Record<string, ProviderInfo>
  [IPC_CHANNELS.app.providersUpdated]: (providers: Record<string, ProviderInfo>) => void
  [IPC_CHANNELS.app.saveFileDialog]: (options: { defaultName: string; content: string }) => Promise<{ success: boolean; filePath?: string }>
  [IPC_CHANNELS.app.saveMonitorConfig]: (config: MonitorConfig) => Promise<void>
  [IPC_CHANNELS.app.loadMonitorConfig]: () => Promise<MonitorConfig | null>
  [IPC_CHANNELS.app.getProvidersContent]: () => Promise<string>
  [IPC_CHANNELS.app.saveProvidersContent]: (content: string) => Promise<{ success: boolean }>
  [IPC_CHANNELS.app.refreshProvidersFromCDN]: () => Promise<{ success: boolean }>

  [IPC_CHANNELS.account.switch]: (params: { account: Account }) => void
  [IPC_CHANNELS.account.getAllAccounts]: () => { id: string; platform: string; accountName: string; avatarUrl: string | null; status: string; tags: string[] | null; contentStyle: string | null; createdAt: number; updatedAt: number }[]
  [IPC_CHANNELS.account.getAccountById]: (id: string) => { id: string; platform: string; accountName: string; avatarUrl: string | null; status: string; createdAt: number; updatedAt: number } | null
  [IPC_CHANNELS.account.createAccount]: (data: { id: string; platform: string; accountName: string; avatarUrl: string | null; cookie: string | null; status: string }) => any
  [IPC_CHANNELS.account.updateAccount]: (id: string, updates: Record<string, unknown>) => boolean
  [IPC_CHANNELS.account.deleteAccount]: (id: string) => boolean

  // AI Provider
  [IPC_CHANNELS.aiProvider.getAllConfigs]: () => any[]
  [IPC_CHANNELS.aiProvider.getConfigByType]: (type: string) => any | null
  [IPC_CHANNELS.aiProvider.upsertConfig]: (data: Record<string, unknown>) => any
  [IPC_CHANNELS.aiProvider.getDecryptedApiKey]: (encryptedKey: string) => string
  [IPC_CHANNELS.aiProvider.deleteConfig]: (id: string) => boolean

  // Auto Reply Rules
  [IPC_CHANNELS.autoReplyRule.getRulesByAccount]: (accountId: string) => any[]
  [IPC_CHANNELS.autoReplyRule.createRule]: (data: Record<string, unknown>) => any
  [IPC_CHANNELS.autoReplyRule.updateRule]: (id: string, updates: Record<string, unknown>) => boolean
  [IPC_CHANNELS.autoReplyRule.deleteRule]: (id: string) => boolean

  // Chat History
  [IPC_CHANNELS.chatHistory.getHistoryByType]: (type: string, limit?: number) => any[]
  [IPC_CHANNELS.chatHistory.getHistoryBySessionId]: (sessionId: string) => any[]
  [IPC_CHANNELS.chatHistory.insertMessage]: (data: Record<string, unknown>) => any
  [IPC_CHANNELS.chatHistory.clearHistoryByType]: (type: string) => number
  [IPC_CHANNELS.chatHistory.clearHistoryBySessionId]: (sessionId: string) => number
  [IPC_CHANNELS.chatHistory.deleteMessage]: (id: string) => boolean

  // Chat Session
  [IPC_CHANNELS.chatSession.getSessionsByType]: (type: string) => any[]
  [IPC_CHANNELS.chatSession.createSession]: (type: string, title: string, id?: string) => any
  [IPC_CHANNELS.chatSession.updateSession]: (id: string, data: { title?: string }) => boolean
  [IPC_CHANNELS.chatSession.deleteSession]: (id: string) => boolean

  // Recording DB
  [IPC_CHANNELS.recording.getRecordingsByTarget]: (targetId: string) => any[]
  [IPC_CHANNELS.recording.getRecordingFiles]: () => any[]

  // Snapshot
  [IPC_CHANNELS.snapshot.getSnapshotsByTarget]: (targetId: string, limit?: number) => any[]
  [IPC_CHANNELS.snapshot.getSnapshotsByTimeRange]: (targetId: string, startTime: number, endTime: number) => any[]
  [IPC_CHANNELS.snapshot.insertSnapshot]: (data: Record<string, unknown>) => any

  // Log
  [IPC_CHANNELS.log]: (message: LogMessage) => void

  // FFmpeg
  [IPC_CHANNELS.ffmpeg.checkStatus]: () => Promise<{ installed: boolean; version: string | null; path: string }>
  [IPC_CHANNELS.ffmpeg.downloadAndInstall]: () => Promise<{ success: boolean; error?: string }>
  [IPC_CHANNELS.ffmpeg.downloadProgress]: (progress: { percent: number; status: string; error?: string }) => void
}

export interface ElectronAPI {
  ipcRenderer: {
    invoke: <Channel extends keyof IpcChannels>(
      channel: Channel,
      ...args: Parameters<IpcChannels[Channel]>
    ) => ReturnType<IpcChannels[Channel]> extends Promise<infer _U>
      ? ReturnType<IpcChannels[Channel]>
      : Promise<ReturnType<IpcChannels[Channel]>>

    send: <Channel extends keyof IpcChannels>(
      channel: Channel,
      ...args: Parameters<IpcChannels[Channel]>
    ) => void

    on: <Channel extends keyof IpcChannels>(
      channel: Channel,
      listener: (...args: Parameters<IpcChannels[Channel]>) => void,
    ) => () => void
  }
}
