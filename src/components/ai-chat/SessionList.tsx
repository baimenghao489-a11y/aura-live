import { memo, useCallback, useRef, useState } from 'react'
import { Edit3Icon, MessageSquarePlusIcon, Trash2Icon } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { ScrollArea } from '@/components/ui/scroll-area'
import type { ChatSession } from '@/hooks/useAIChat'

interface SessionListProps {
  sessions: ChatSession[]
  currentSessionId: string | null
  onNewSession: () => void
  onSwitchSession: (id: string) => void
  onDeleteSession: (id: string) => void
  onRenameSession: (id: string, title: string) => void
}

const SessionItem = memo(
  ({
    session,
    isActive,
    onSwitch,
    onDelete,
    onRename,
  }: {
    session: ChatSession
    isActive: boolean
    onSwitch: () => void
    onDelete: () => void
    onRename: (title: string) => void
  }) => {
    const [editing, setEditing] = useState(false)
    const [editValue, setEditValue] = useState(session.title)
    const inputRef = useRef<HTMLInputElement>(null)

    const handleDoubleClick = useCallback(() => {
      setEditValue(session.title)
      setEditing(true)
      setTimeout(() => inputRef.current?.focus(), 0)
    }, [session.title])

    const handleSubmit = useCallback(() => {
      const trimmed = editValue.trim()
      if (trimmed && trimmed !== session.title) {
        onRename(trimmed)
      }
      setEditing(false)
    }, [editValue, session.title, onRename])

    const handleKeyDown = useCallback(
      (e: React.KeyboardEvent) => {
        if (e.key === 'Enter') {
          handleSubmit()
        } else if (e.key === 'Escape') {
          setEditing(false)
        }
      },
      [handleSubmit],
    )

    return (
      <div
        className={`group flex items-center gap-1 px-3 py-2 rounded-md cursor-pointer transition-colors ${
          isActive
            ? 'bg-primary/10 text-primary'
            : 'hover:bg-muted text-muted-foreground hover:text-foreground'
        }`}
        onClick={onSwitch}
      >
        {editing ? (
          <Input
            ref={inputRef}
            value={editValue}
            onChange={e => setEditValue(e.target.value)}
            onBlur={handleSubmit}
            onKeyDown={handleKeyDown}
            className="h-7 text-sm"
            onClick={e => e.stopPropagation()}
          />
        ) : (
          <span
            className="flex-1 text-sm truncate"
            onDoubleClick={handleDoubleClick}
          >
            {session.title}
          </span>
        )}

        <div className="flex items-center gap-0.5 opacity-0 group-hover:opacity-100 transition-opacity">
          {!editing && (
            <Button
              variant="ghost"
              size="icon"
              className="h-6 w-6"
              onClick={e => {
                e.stopPropagation()
                handleDoubleClick()
              }}
            >
              <Edit3Icon className="h-3 w-3" />
            </Button>
          )}
          <Button
            variant="ghost"
            size="icon"
            className="h-6 w-6 hover:text-destructive"
            onClick={e => {
              e.stopPropagation()
              onDelete()
            }}
          >
            <Trash2Icon className="h-3 w-3" />
          </Button>
        </div>
      </div>
    )
  },
)

export default function SessionList({
  sessions,
  currentSessionId,
  onNewSession,
  onSwitchSession,
  onDeleteSession,
  onRenameSession,
}: SessionListProps) {
  return (
    <div className="flex flex-col h-full">
      <div className="flex items-center justify-between px-3 py-3 border-b">
        <span className="text-sm font-medium">对话列表</span>
        <Button variant="ghost" size="icon" className="h-7 w-7" onClick={onNewSession}>
          <MessageSquarePlusIcon className="h-4 w-4" />
        </Button>
      </div>

      <ScrollArea className="flex-1 py-1">
        <div className="space-y-0.5 px-2">
          {sessions.map(session => (
            <SessionItem
              key={session.id}
              session={session}
              isActive={session.id === currentSessionId}
              onSwitch={() => onSwitchSession(session.id)}
              onDelete={() => onDeleteSession(session.id)}
              onRename={(title) => onRenameSession(session.id, title)}
            />
          ))}
        </div>
      </ScrollArea>
    </div>
  )
}
