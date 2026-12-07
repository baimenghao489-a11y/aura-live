import {
  ChevronDownIcon,
  ChevronUpIcon,
  HeartIcon,
  MessageCircleIcon,
  GiftIcon,
  UserPlusIcon,
  LogInIcon,
  UsersIcon,
} from 'lucide-react'
import React, { useEffect, useRef, useState } from 'react'
import { Badge } from '@/components/ui/badge'
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from '@/components/ui/collapsible'

interface RealtimePanelProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  messages: WSRealtimeMessage[]
  onlineCount: number
  compact?: boolean
  fixedHeight?: boolean
}

type TabType = 'all' | WSRealtimeMessageType

const tabs: { key: TabType; label: string; icon: React.ReactNode }[] = [
  { key: 'all', label: '全部', icon: null },
  { key: 'chat', label: '弹幕', icon: <MessageCircleIcon className="h-3 w-3" /> },
  { key: 'gift', label: '礼物', icon: <GiftIcon className="h-3 w-3" /> },
  { key: 'like', label: '点赞', icon: <HeartIcon className="h-3 w-3" /> },
  { key: 'welcome', label: '进场', icon: <LogInIcon className="h-3 w-3" /> },
  { key: 'follow', label: '关注', icon: <UserPlusIcon className="h-3 w-3" /> },
]

const iconMap: Record<WSRealtimeMessageType, React.ReactNode> = {
  chat: <MessageCircleIcon className="h-3 w-3" />,
  gift: <GiftIcon className="h-3 w-3" />,
  like: <HeartIcon className="h-3 w-3" />,
  welcome: <LogInIcon className="h-3 w-3" />,
  follow: <UserPlusIcon className="h-3 w-3" />,
  system: <UsersIcon className="h-3 w-3" />,
}

const colorMap: Record<WSRealtimeMessageType, string> = {
  chat: 'text-blue-500',
  gift: 'text-pink-500',
  like: 'text-red-500',
  welcome: 'text-green-500',
  follow: 'text-purple-500',
  system: 'text-muted-foreground',
}

const borderMap: Record<WSRealtimeMessageType, string> = {
  chat: 'border-l-blue-400',
  gift: 'border-l-pink-400',
  like: 'border-l-red-400',
  welcome: 'border-l-green-400',
  follow: 'border-l-purple-400',
  system: 'border-l-gray-300',
}

function formatContent(msg: WSRealtimeMessage): string {
  switch (msg.type) {
    case 'chat':
      return msg.content || ''
    case 'gift':
      return `送出 ${msg.giftName || '礼物'}${msg.giftCount && msg.giftCount > 1 ? ` x${msg.giftCount}` : ''}`
    case 'like':
      return `点赞${msg.count && msg.count > 1 ? ` x${msg.count}` : ''}`
    case 'welcome':
      return '进入了直播间'
    case 'follow':
      return '关注了主播'
    case 'system':
      return ''
    default:
      return ''
  }
}

function getCountByType(messages: WSRealtimeMessage[], type: WSRealtimeMessageType): number {
  return messages.filter(m => m.type === type).length
}

export default function RealtimePanel({ open, onOpenChange, messages, onlineCount, compact, fixedHeight }: RealtimePanelProps) {
  const scrollRef = useRef<HTMLDivElement>(null)
  const [autoScroll, setAutoScroll] = useState(true)
  const [newMsgCount, setNewMsgCount] = useState(0)
  const [activeTab, setActiveTab] = useState<TabType>('all')
  const prevLenRef = useRef(messages.length)

  useEffect(() => {
    if (messages.length > prevLenRef.current) {
      if (autoScroll) {
        requestAnimationFrame(() => {
          if (scrollRef.current) {
            scrollRef.current.scrollTop = scrollRef.current.scrollHeight
          }
        })
      } else {
        setNewMsgCount(prev => prev + (messages.length - prevLenRef.current))
      }
    }
    prevLenRef.current = messages.length
  }, [messages.length, autoScroll])

  const handleScroll = () => {
    if (!scrollRef.current) return
    const el = scrollRef.current
    const atBottom = el.scrollHeight - el.scrollTop - el.clientHeight < 40
    setAutoScroll(atBottom)
    if (atBottom) setNewMsgCount(0)
  }

  const scrollToBottom = () => {
    if (scrollRef.current) {
      scrollRef.current.scrollTop = scrollRef.current.scrollHeight
      setAutoScroll(true)
      setNewMsgCount(0)
    }
  }

  const filteredMessages = activeTab === 'all'
    ? messages
    : messages.filter(m => m.type === activeTab)

  const chatCount = getCountByType(messages, 'chat')
  const giftCount = getCountByType(messages, 'gift')
  const likeCount = getCountByType(messages, 'like')
  const welcomeCount = getCountByType(messages, 'welcome')
  const followCount = getCountByType(messages, 'follow')

  return (
    <Collapsible open={open} onOpenChange={onOpenChange}>
      <CollapsibleTrigger className="flex items-center gap-2 text-xs text-muted-foreground hover:text-foreground transition-colors w-full py-1.5 group">
        <span className="flex items-center gap-1.5">
          <MessageCircleIcon className="h-3.5 w-3.5" />
          实时互动
        </span>
        {chatCount > 0 && <span className="text-blue-500 text-[10px]">弹幕{chatCount}</span>}
        {giftCount > 0 && <span className="text-pink-500 text-[10px]">礼物{giftCount}</span>}
        {likeCount > 0 && <span className="text-red-500 text-[10px]">点赞{likeCount}</span>}
        {welcomeCount > 0 && <span className="text-green-500 text-[10px]">进场{welcomeCount}</span>}
        {followCount > 0 && <span className="text-purple-500 text-[10px]">关注{followCount}</span>}
        {onlineCount > 0 && (
          <Badge variant="outline" className="text-[10px] px-1.5 py-0 h-4 text-green-500 border-green-500/30">
            在线 {onlineCount}
          </Badge>
        )}
        <span className="ml-auto">
          {open ? <ChevronUpIcon className="h-3 w-3" /> : <ChevronDownIcon className="h-3 w-3" />}
        </span>
      </CollapsibleTrigger>
      <CollapsibleContent>
        <div className="space-y-2">
          <div className="flex gap-0.5 border-b">
            {tabs.map(tab => (
              <button
                key={tab.key}
                onClick={() => setActiveTab(tab.key)}
                className={`flex items-center gap-1 px-2 py-1 text-[10px] transition-colors border-b-2 -mb-px ${
                  activeTab === tab.key
                    ? 'border-primary text-foreground font-medium'
                    : 'border-transparent text-muted-foreground hover:text-foreground'
                }`}
              >
                {tab.icon}
                {tab.label}
              </button>
            ))}
          </div>
          <div className="relative">
            <div
              ref={scrollRef}
              onScroll={handleScroll}
              className={`${fixedHeight ? 'h-[400px]' : compact ? 'max-h-40' : 'max-h-72'} overflow-y-auto border rounded-md bg-muted/30 p-2 space-y-1`}
            >
              {filteredMessages.length === 0 ? (
                <p className="text-xs text-muted-foreground text-center py-4">
                  {activeTab === 'all' ? '等待实时数据…' : '暂无此类消息'}
                </p>
              ) : (
                filteredMessages.map((msg, i) => {
                  const text = formatContent(msg)
                  if (!text && msg.type === 'system') return null
                  return (
                    <div
                      key={`${msg.timestamp}-${i}`}
                      className={`flex items-start gap-1.5 text-xs leading-relaxed border-l-2 pl-2 ${borderMap[msg.type]}`}
                    >
                      <span className={`mt-0.5 flex-shrink-0 ${colorMap[msg.type]}`}>
                        {iconMap[msg.type]}
                      </span>
                      {msg.type === 'chat' ? (
                        <>
                          <span className="font-medium text-muted-foreground whitespace-nowrap">
                            {msg.user?.name || '匿名'}:
                          </span>
                          <span className="text-foreground break-all">{msg.content}</span>
                        </>
                      ) : (
                        <>
                          <span className="font-medium text-muted-foreground whitespace-nowrap">
                            {msg.user?.name || '匿名'}
                          </span>
                          <span className="text-muted-foreground">{text}</span>
                        </>
                      )}
                    </div>
                  )
                })
              )}
            </div>
            {newMsgCount > 0 && !autoScroll && (
              <button
                onClick={scrollToBottom}
                className="absolute bottom-2 left-1/2 -translate-x-1/2 bg-primary text-primary-foreground text-xs px-3 py-1 rounded-full shadow-md hover:opacity-90 transition-opacity"
              >
                ↓ {newMsgCount} 条新消息
              </button>
            )}
          </div>
        </div>
      </CollapsibleContent>
    </Collapsible>
  )
}
