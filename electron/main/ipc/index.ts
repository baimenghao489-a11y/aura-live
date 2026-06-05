import { setupAIChatIpcHandlers } from './aichat'
import { registerChatHistoryIPC } from './chatHistory'
import { setupAppIpcHandlers } from './app'
import { registerAccountIPC } from './account'
import { registerAutoReplyRuleIPC } from './autoReplyRule'
import { setupAutoMessageIpcHandlers } from './autoMessage'
import { setupAutoPopUpIpcHandlers } from './autoPopUp'
import { setupBrowserIpcHandlers } from './browser'
import { setupAutoReplyIpcHandlers } from './commentListener'
import { setupLiveControlIpcHandlers } from './connection'
import { registerAIProviderIPC } from './aiProvider'
import { registerMonitorIPC } from './monitor'
import { setupPinCommentIpcHandler } from './pinComment'
import { registerRecordingIPC } from './recording'
import { setupRedPacketIpcHandlers } from './redPacket'
import { setupUpdateIpcHandlers } from './update'
import { registerReviewIPC } from './review'
import { registerVideoTaskIPC } from './videoTask'
import { registerNotifierIPC } from './notifier'
import { registerContentMonitorIPC } from './contentMonitor'
import { registerSnapshotIPC } from './snapshot'
import { registerFFmpegIPC } from './ffmpeg'
import { setupBusinessDataIpcHandlers } from './businessData'
import { registerClipIPC } from './clip'
import { registerDouyinCookieIPC } from './douyinCookie'

setupLiveControlIpcHandlers()
setupAIChatIpcHandlers()
setupAutoPopUpIpcHandlers()
setupAutoReplyIpcHandlers()
setupAutoMessageIpcHandlers()
setupBrowserIpcHandlers()
setupAppIpcHandlers()
setupUpdateIpcHandlers()
setupPinCommentIpcHandler()
setupRedPacketIpcHandlers()
registerMonitorIPC()
registerRecordingIPC()
registerReviewIPC()
registerVideoTaskIPC()
registerNotifierIPC()
registerContentMonitorIPC()
registerAIProviderIPC()
registerAccountIPC()
registerAutoReplyRuleIPC()
registerChatHistoryIPC()
registerSnapshotIPC()
registerFFmpegIPC()
setupBusinessDataIpcHandlers()
registerClipIPC()
registerDouyinCookieIPC()
