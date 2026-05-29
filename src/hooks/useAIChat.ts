import { create } from 'zustand'
import { immer } from 'zustand/middleware/immer'
import { useEffect } from 'react'
import { IPC_CHANNELS } from 'shared/ipcChannels'

export interface ChatMessage {
  id: string
  role: 'user' | 'assistant' | 'system'
  content: string
  reasoning_content?: string
  timestamp: number
  isError?: boolean
  provider?: string | null
  model?: string | null
  tokenUsed?: number | null
}

export interface ChatSession {
  id: string
  type: 'chat' | 'autoReply'
  title: string
  createdAt: number
  updatedAt: number
}

type Status = 'ready' | 'waiting' | 'replying'

interface AIChatStore {
  sessions: ChatSession[]
  currentSessionId: string | null
  messages: ChatMessage[]
  messagesBySession: Record<string, ChatMessage[]>
  status: Status
  loaded: boolean
  setLoaded: (loaded: boolean) => void
  loadSessions: () => Promise<void>
  loadSessionMessages: (sessionId: string) => Promise<void>
  createSession: () => Promise<string>
  switchSession: (sessionId: string) => void
  deleteSession: (sessionId: string) => Promise<void>
  updateSessionTitle: (sessionId: string, title: string) => Promise<void>
  addMessage: (message: Omit<ChatMessage, 'id' | 'timestamp'>) => Promise<void>
  appendToChat: (chunk: string) => void
  appendToReasoning: (chunk: string) => void
  tryToHandleEmptyMessage: (message: string) => void
  setMessages: (messages: ChatMessage[]) => void
  setStatus: (status: Status) => void
  clearMessages: () => Promise<void>
  persistAssistantMessage: () => Promise<void>
  autoScroll: boolean
  setAutoScroll: (value: boolean) => void
}

function formatSessionTitle(content: string): string {
  return content.slice(0, 50) + (content.length > 50 ? '...' : '')
}

export const useAIChatStore = create<AIChatStore>()(
  immer(set => {
    return {
      sessions: [],
      currentSessionId: null,
      messages: [],
      messagesBySession: {},
      status: 'ready',
      loaded: false,
      setLoaded: (loaded: boolean) => set({ loaded }),

      loadSessions: async () => {
        try {
          const sessions: ChatSession[] = await window.ipcRenderer.invoke(
            IPC_CHANNELS.chatSession.getSessionsByType,
            'chat',
          )
          set(state => {
            state.sessions = sessions
            state.loaded = true
          })
        } catch (err) {
          console.error('Failed to load chat sessions:', err)
          set({ loaded: true })
        }
      },

      loadSessionMessages: async (sessionId: string) => {
        try {
          const messages: { id: string; role: string; content: string; provider: string | null; model: string | null; tokenUsed: number | null; createdAt: number }[] = await window.ipcRenderer.invoke(
            IPC_CHANNELS.chatHistory.getHistoryBySessionId,
            sessionId,
          )
          set(state => {
            const msgs = messages.map(msg => ({
              id: msg.id,
              role: msg.role as any,
              content: msg.content,
              provider: msg.provider,
              model: msg.model,
              tokenUsed: msg.tokenUsed,
              timestamp: msg.createdAt,
            }))
            state.messagesBySession[sessionId] = msgs
            if (state.currentSessionId === sessionId) {
              state.messages = msgs
            }
          })
        } catch (err) {
          console.error('Failed to load session messages:', err)
        }
      },

      createSession: async () => {
        const id = crypto.randomUUID()
        const now = Date.now()
        try {
          await window.ipcRenderer.invoke(IPC_CHANNELS.chatSession.createSession, 'chat', '新对话', id)
          set(state => {
            state.sessions.unshift({
              id,
              type: 'chat',
              title: '新对话',
              createdAt: now,
              updatedAt: now,
            })
            state.currentSessionId = id
            state.messagesBySession[id] = []
            state.messages = []
          })
        } catch (err) {
          console.error('Failed to create session in database:', err)
        }
        return id
      },

      switchSession: (sessionId: string) => {
        set(state => {
          state.currentSessionId = sessionId
          state.messages = state.messagesBySession[sessionId] || []
        })
      },

      deleteSession: async (sessionId: string) => {
        try {
          await window.ipcRenderer.invoke(IPC_CHANNELS.chatHistory.clearHistoryBySessionId, sessionId)
          await window.ipcRenderer.invoke(IPC_CHANNELS.chatSession.deleteSession, sessionId)
          set(state => {
            state.sessions = state.sessions.filter(s => s.id !== sessionId)
            delete state.messagesBySession[sessionId]
            if (state.currentSessionId === sessionId) {
              const nextId = state.sessions[0]?.id || null
              state.currentSessionId = nextId
              state.messages = nextId ? state.messagesBySession[nextId] || [] : []
            }
          })
        } catch (err) {
          console.error('Failed to delete session:', err)
        }
      },

      updateSessionTitle: async (sessionId: string, title: string) => {
        try {
          await window.ipcRenderer.invoke(IPC_CHANNELS.chatSession.updateSession, sessionId, { title })
          set(state => {
            const session = state.sessions.find(s => s.id === sessionId)
            if (session) {
              session.title = title
              session.updatedAt = Date.now()
            }
          })
        } catch (err) {
          console.error('Failed to update session title:', err)
        }
      },

      addMessage: async (message) => {
        const state = useAIChatStore.getState()
        let sessionId = state.currentSessionId

        if (!sessionId) {
          sessionId = await useAIChatStore.getState().createSession()
        }

        const newMessage: ChatMessage = {
          ...message,
          id: crypto.randomUUID(),
          timestamp: Date.now(),
        }

        set(s => {
          if (!s.messagesBySession[sessionId!]) {
            s.messagesBySession[sessionId!] = []
          }
          s.messagesBySession[sessionId!].push(newMessage)
          if (s.currentSessionId === sessionId) {
            s.messages = s.messagesBySession[sessionId!]
          }
        })

        try {
          await window.ipcRenderer.invoke(IPC_CHANNELS.chatHistory.insertMessage, {
            sessionId,
            type: 'chat',
            role: message.role,
            content: message.content,
            provider: message.provider || null,
            model: message.model || null,
            tokenUsed: message.tokenUsed || null,
          })

          if (message.role === 'user') {
            const currentSessions = useAIChatStore.getState().sessions
            const session = currentSessions.find(s => s.id === sessionId)
            if (session && session.title === '新对话') {
              await useAIChatStore.getState().updateSessionTitle(sessionId, formatSessionTitle(message.content))
            }
          }
        } catch (err) {
          console.error('Failed to save message to database:', err)
        }
      },

      appendToChat: chunk => {
        set(state => {
          const sessionId = state.currentSessionId
          if (!sessionId) return
          const messages = state.messagesBySession[sessionId]
          if (!messages) return
          if (messages[messages.length - 1]?.role !== 'assistant') {
            messages.push({
              role: 'assistant',
              content: chunk,
              id: crypto.randomUUID(),
              timestamp: Date.now(),
            })
          } else {
            messages[messages.length - 1].content += chunk
          }
          state.messages = messages
        })
      },

      appendToReasoning: chunk => {
        set(state => {
          const sessionId = state.currentSessionId
          if (!sessionId) return
          const messages = state.messagesBySession[sessionId]
          if (!messages) return
          if (messages[messages.length - 1]?.role !== 'assistant') {
            messages.push({
              role: 'assistant',
              reasoning_content: chunk,
              content: '',
              id: crypto.randomUUID(),
              timestamp: Date.now(),
            })
          } else {
            const last = messages[messages.length - 1]
            last.reasoning_content = (last.reasoning_content || '') + chunk
          }
          state.messages = messages
        })
      },

      tryToHandleEmptyMessage: message => {
        set(state => {
          const sessionId = state.currentSessionId
          if (!sessionId) return
          const messages = state.messagesBySession[sessionId]
          if (!messages) return
          const lastRole = messages[messages.length - 1]?.role
          if (!lastRole || lastRole === 'user') {
            messages.push({
              role: 'assistant',
              content: message,
              id: crypto.randomUUID(),
              timestamp: Date.now(),
              isError: true,
            })
          }
          state.messages = messages
        })
      },

      setMessages: (newMessages: ChatMessage[]) => {
        set(state => {
          const sessionId = state.currentSessionId
          if (sessionId) {
            state.messagesBySession[sessionId] = newMessages
            state.messages = newMessages
          }
        })
      },

      setStatus: status => {
        set(state => {
          state.status = status
        })
      },

      clearMessages: async () => {
        const state = useAIChatStore.getState()
        const sessionId = state.currentSessionId
        if (!sessionId) return

        set(s => {
          s.messagesBySession[sessionId] = []
          s.messages = []
        })

        try {
          await window.ipcRenderer.invoke(IPC_CHANNELS.chatHistory.clearHistoryBySessionId, sessionId)
        } catch (err) {
          console.error('Failed to clear chat history:', err)
        }
      },

      persistAssistantMessage: async () => {
        const state = useAIChatStore.getState()
        const sessionId = state.currentSessionId
        if (!sessionId) return
        const messages = state.messagesBySession[sessionId]
        if (!messages || messages.length === 0) return
        const last = messages[messages.length - 1]
        if (last.role !== 'assistant') return

        try {
          await window.ipcRenderer.invoke(IPC_CHANNELS.chatHistory.insertMessage, {
            sessionId,
            type: 'chat',
            role: 'assistant',
            content: last.content,
            provider: null,
            model: null,
            tokenUsed: null,
          })
        } catch (err) {
          console.error('Failed to persist assistant message:', err)
        }
      },

      autoScroll: true,
      setAutoScroll: value => set({ autoScroll: value }),
    }
  }),
)

export function useAIChatWithPersistence() {
  const loaded = useAIChatStore(s => s.loaded)
  const sessions = useAIChatStore(s => s.sessions)
  const currentSessionId = useAIChatStore(s => s.currentSessionId)
  const messages = useAIChatStore(s => s.messages)
  const status = useAIChatStore(s => s.status)
  const loadSessions = useAIChatStore(s => s.loadSessions)
  const loadSessionMessages = useAIChatStore(s => s.loadSessionMessages)

  useEffect(() => {
    if (!loaded) {
      loadSessions()
    }
  }, [loaded, loadSessions])

  useEffect(() => {
    if (loaded && sessions.length > 0 && !currentSessionId) {
      useAIChatStore.getState().switchSession(sessions[0].id)
    }
  }, [loaded, sessions, currentSessionId])

  useEffect(() => {
    if (currentSessionId && !useAIChatStore.getState().messagesBySession[currentSessionId]) {
      loadSessionMessages(currentSessionId)
    }
  }, [currentSessionId, loadSessionMessages])

  if (!loaded) {
    return { messages: [], status, sessions: [], currentSessionId: null }
  }

  return {
    messages,
    status,
    sessions,
    currentSessionId,
  }
}
