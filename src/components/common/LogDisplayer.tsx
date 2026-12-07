import { useMemoizedFn } from 'ahooks'
import type { LogMessage } from 'electron-log'
import { ChevronUpIcon, PinIcon, PinOffIcon } from 'lucide-react'
import { useCallback, useEffect, useId, useRef, useState } from 'react'
import { IPC_CHANNELS } from 'shared/ipcChannels'
import { Button } from '@/components/ui/button'
import { ScrollArea } from '@/components/ui/scroll-area'
import { Switch } from '@/components/ui/switch'
import { useIpcListener } from '@/hooks/useIpc'
import { cn } from '@/lib/utils'

interface ParsedLog {
  id: string
  timestamp: string
  module: string
  level: string
  message: string
}

const MAX_LOG_MESSAGES = 200

const PANEL_HEIGHT = 220 // 展开高度
const BAR_HEIGHT = 36 // 折叠时仅保留标题栏高度

export default function LogDisplayer() {
  const [logMessages, setLogMessages] = useState<ParsedLog[]>([])
  const [autoScroll, setAutoScroll] = useState(true)
  const [collapsed, setCollapsed] = useState(true)
  const [pinned, setPinned] = useState(false)
  const scrollAreaRef = useRef<HTMLDivElement>(null)
  const viewportRef = useRef<HTMLDivElement>(null)

  // 有新日志时：如果折叠且未固定，不展开；如果折叠但有错误日志，短暂闪烁提示
  const [hasNew, setHasNew] = useState(false)
  const newTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)

  const scrollToBottom = useCallback(() => {
    if (viewportRef.current && autoScroll) {
      const scrollContainer = viewportRef.current
      requestAnimationFrame(() => {
        scrollContainer.scrollTop = scrollContainer.scrollHeight
      })
    }
  }, [autoScroll])

  const parseLogMessage = (log: LogMessage): ParsedLog | null => {
    if (!log.data || log.data.length === 0) return null
    return {
      id: crypto.randomUUID(),
      timestamp: log.date.toLocaleString(),
      module: log.scope ?? 'App',
      level: typeof log.level === 'string' ? log.level.toUpperCase() : 'INFO',
      message: log.data.map(String).join(' ').split('\n')[0],
    }
  }

  useEffect(() => {
    if (scrollAreaRef.current) {
      const viewport = scrollAreaRef.current.querySelector<HTMLDivElement>('[data-radix-scroll-area-viewport]')
      if (viewport) viewportRef.current = viewport
    }
  }, [])

  const handleLogMessage = useCallback(
    (message: LogMessage) => {
      const parsed = parseLogMessage(message)
      if (parsed) {
        setLogMessages(prev => [...prev.slice(-MAX_LOG_MESSAGES + 1), parsed])
        if (autoScroll) scrollToBottom()
        // 折叠时闪烁提示
        if (collapsed && !pinned) {
          setHasNew(true)
          if (newTimerRef.current !== null) {
            clearTimeout(newTimerRef.current)
            newTimerRef.current = null
          }
          newTimerRef.current = setTimeout(() => setHasNew(false), 2000)
        }
      }
    },
    [autoScroll, scrollToBottom, collapsed, pinned],
  )

  useIpcListener(IPC_CHANNELS.log, handleLogMessage)

  const autoScrollId = useId()

  const toggleCollapse = () => setCollapsed(c => !c)

  return (
    <div
      className="flex flex-col bg-background border-t"
      style={{ height: collapsed ? BAR_HEIGHT : PANEL_HEIGHT }}
    >
      {/* 标题栏 — 始终可见 */}
      <div
        className={cn(
          'flex items-center justify-between px-4 shrink-0 cursor-pointer select-none transition-colors',
          collapsed ? 'h-full hover:bg-muted/30' : 'py-1.5 border-b',
          hasNew && collapsed && 'bg-primary/5',
        )}
        onClick={collapsed ? toggleCollapse : undefined}
      >
        <div className="flex items-center gap-2">
          <h3 className="text-sm font-medium">运行日志</h3>
          <span className="text-xs text-muted-foreground">{logMessages.length} 条记录</span>
          {hasNew && collapsed && (
            <span className="text-xs text-primary animate-pulse">有新日志</span>
          )}
        </div>
        <div className="flex items-center gap-2">
          {/* 展开状态下的工具栏 */}
          {!collapsed && (
            <>
              <div className="flex items-center gap-2">
                <Switch id={autoScrollId} checked={autoScroll} onCheckedChange={setAutoScroll} />
                <label htmlFor={autoScrollId} className="text-xs text-muted-foreground cursor-pointer select-none">
                  自动滚动
                </label>
              </div>
              <Button
                variant="ghost"
                size="sm"
                onClick={() => { setLogMessages([]); scrollToBottom() }}
                className="text-xs h-7 px-2 text-muted-foreground hover:text-destructive"
              >
                清空
              </Button>
              <div className="w-px h-4 bg-border" />
              <Button
                variant="ghost"
                size="sm"
                onClick={e => { e.stopPropagation(); setPinned(p => !p) }}
                className={cn('text-xs h-7 px-2', pinned ? 'text-primary' : 'text-muted-foreground')}
                title={pinned ? '取消固定' : '固定展开'}
              >
                {pinned ? <PinOffIcon className="h-3.5 w-3.5" /> : <PinIcon className="h-3.5 w-3.5" />}
                {pinned ? '已固定' : '固定'}
              </Button>
            </>
          )}
          {/* 展开/折叠按钮 */}
          <Button
            variant="ghost"
            size="sm"
            onClick={e => { e.stopPropagation(); toggleCollapse() }}
            className="text-xs h-7 px-2 text-muted-foreground"
          >
            <ChevronUpIcon className={cn('h-4 w-4 transition-transform', collapsed && 'rotate-180')} />
            {collapsed ? '展开' : '折叠'}
          </Button>
        </div>
      </div>

      {/* 日志内容 — 仅展开时显示 */}
      {!collapsed && (
        <ScrollArea ref={scrollAreaRef} className="flex-1">
          <div className="px-4 py-2 font-mono text-xs">
            {logMessages.length === 0 ? (
              <p className="text-muted-foreground py-4 text-center">暂无日志</p>
            ) : (
              logMessages.map((log, index) => (
                <LogItem key={log.id} log={log} index={index} />
              ))
            )}
          </div>
        </ScrollArea>
      )}
    </div>
  )
}

function LogItem({ log, index }: { log: ParsedLog; index: number }) {
  const getLevelColor = useMemoizedFn((level: string): string => {
    switch (level.toUpperCase()) {
      case 'ERROR': return 'text-destructive font-medium'
      case 'FATAL': return 'text-destructive font-bold'
      case 'WARN': return 'text-warning font-medium'
      case 'DEBUG': return 'text-blue-600'
      case 'INFO': return 'text-muted-foreground'
      case 'SUCCESS': return 'text-emerald-600'
      case 'NOTE': return 'text-purple-600'
      default: return 'text-muted-foreground'
    }
  })
  return (
    <div className={cn('flex gap-2 items-start py-0.5 whitespace-nowrap', index % 2 === 0 && 'bg-muted/30')}>
      <span className="text-muted-foreground shrink-0">[{log.timestamp}]</span>
      <span className="text-foreground/70 shrink-0">[{log.module}]</span>
      <span className={cn('shrink-0', getLevelColor(log.level))}>{log.level}</span>
      <span className="text-foreground truncate">{log.message}</span>
    </div>
  )
}
