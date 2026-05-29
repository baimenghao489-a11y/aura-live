import { TrashIcon } from 'lucide-react'
import { useEffect } from 'react'
import AIModelInfo from '@/components/ai-chat/AIModelInfo'
import { APIKeyDialog } from '@/components/ai-chat/APIKeyDialog'
import SessionList from '@/components/ai-chat/SessionList'
import { Button } from '@/components/ui/button'
import { useAIChatStore } from '@/hooks/useAIChat'
import ChatBox from './components/ChatBox'

export default function AIChat() {
  const sessions = useAIChatStore(s => s.sessions)
  const loaded = useAIChatStore(s => s.loaded)
  const currentSessionId = useAIChatStore(s => s.currentSessionId)
  const messages = useAIChatStore(s => s.messages)
  const createSession = useAIChatStore(s => s.createSession)
  const switchSession = useAIChatStore(s => s.switchSession)
  const deleteSession = useAIChatStore(s => s.deleteSession)
  const updateSessionTitle = useAIChatStore(s => s.updateSessionTitle)
  const clearMessages = useAIChatStore(s => s.clearMessages)
  const loadSessions = useAIChatStore(s => s.loadSessions)
  const loadSessionMessages = useAIChatStore(s => s.loadSessionMessages)

  useEffect(() => {
    if (!loaded) {
      loadSessions()
    }
  }, [loaded, loadSessions])

  useEffect(() => {
    if (loaded && sessions.length > 0 && !currentSessionId) {
      switchSession(sessions[0].id)
    }
  }, [loaded, sessions, currentSessionId, switchSession])

  useEffect(() => {
    if (currentSessionId && !useAIChatStore.getState().messagesBySession[currentSessionId]) {
      loadSessionMessages(currentSessionId)
    }
  }, [currentSessionId, loadSessionMessages])

  return (
    <div className="flex h-full overflow-hidden">
      <aside className="w-64 border-r flex-shrink-0">
        <SessionList
          sessions={sessions}
          currentSessionId={currentSessionId}
          onNewSession={createSession}
          onSwitchSession={switchSession}
          onDeleteSession={deleteSession}
          onRenameSession={updateSessionTitle}
        />
      </aside>

      <div className="flex-1 flex flex-col min-w-0">
        <div className="flex items-center justify-between px-6 py-3 border-b">
          <div className="flex items-center gap-4">
            <div>
              <h1 className="text-xl font-bold tracking-tight">AI 助手</h1>
              <p className="text-sm text-muted-foreground">与 AI 助手进行对话，获取帮助。</p>
            </div>
            <AIModelInfo />
          </div>
          <div className="flex items-center gap-2">
            <APIKeyDialog />
            <Button
              variant="ghost"
              size="sm"
              onClick={clearMessages}
              disabled={messages.length === 0}
              className="text-muted-foreground hover:text-destructive"
            >
              <TrashIcon className="mr-2 h-4 w-4" />
              清空对话
            </Button>
          </div>
        </div>

        <div className="flex-1 min-h-0">
          <ChatBox />
        </div>
      </div>
    </div>
  )
}
