import { IPC_CHANNELS } from 'shared/ipcChannels'
import { chatHistoryDao, chatSessionDao } from '#/database'
import { typedIpcMainHandle } from '#/utils'

export function registerChatHistoryIPC(): void {
  typedIpcMainHandle(IPC_CHANNELS.chatHistory.getHistoryByType, (_event, type: string, limit?: number) => {
    return chatHistoryDao.getHistoryByType(type, limit || 100)
  })

  typedIpcMainHandle(IPC_CHANNELS.chatHistory.getHistoryBySessionId, (_event, sessionId: string) => {
    return chatHistoryDao.getHistoryBySessionId(sessionId)
  })

  typedIpcMainHandle(IPC_CHANNELS.chatHistory.insertMessage, (_event, data: Record<string, unknown>) => {
    return chatHistoryDao.insertHistory(data as any)
  })

  typedIpcMainHandle(IPC_CHANNELS.chatHistory.clearHistoryByType, (_event, type: string) => {
    return chatHistoryDao.clearHistoryByType(type)
  })

  typedIpcMainHandle(IPC_CHANNELS.chatHistory.clearHistoryBySessionId, (_event, sessionId: string) => {
    return chatHistoryDao.clearHistoryBySessionId(sessionId)
  })

  typedIpcMainHandle(IPC_CHANNELS.chatHistory.deleteMessage, (_event, id: string) => {
    return chatHistoryDao.deleteHistory(id)
  })

  typedIpcMainHandle(IPC_CHANNELS.chatSession.getSessionsByType, (_event, type: string) => {
    return chatSessionDao.getSessionsByType(type)
  })

  typedIpcMainHandle(IPC_CHANNELS.chatSession.createSession, (_event, type: string, title: string, id?: string) => {
    return chatSessionDao.createSession(type as 'chat' | 'autoReply', title, id)
  })

  typedIpcMainHandle(IPC_CHANNELS.chatSession.updateSession, (_event, id: string, data: { title?: string }) => {
    return chatSessionDao.updateSession(id, data)
  })

  typedIpcMainHandle(IPC_CHANNELS.chatSession.deleteSession, (_event, id: string) => {
    return chatSessionDao.deleteSession(id)
  })
}
