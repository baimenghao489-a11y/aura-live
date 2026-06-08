import { SendIcon, BotIcon, UserIcon, Loader2Icon, RefreshCwIcon, AlertCircleIcon } from 'lucide-react'
import { useCallback, useEffect, useRef, useState } from 'react'
import Markdown from 'react-markdown'
import remarkGfm from 'remark-gfm'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { ScrollArea } from '@/components/ui/scroll-area'
import { Textarea } from '@/components/ui/textarea'
import { useAIProvider } from '@/hooks/useAIProvider'
import { useToast } from '@/hooks/useToast'
import { IPC_CHANNELS } from 'shared/ipcChannels'

interface ChatMessage {
  role: 'user' | 'assistant'
  content: string
  isError?: boolean
}

interface ReviewChatProps {
  record: MonitorHistoryRecord | null
  review: any
  asrSegments?: { start: string; text: string }[]
}

function buildSystemPrompt(record: MonitorHistoryRecord | null, review: any, asrSegments?: { start: string; text: string }[]): string {
  if (!record && !review) return '你是一个直播运营分析助手。'

  const parts: string[] = ['你是一个专业的直播运营分析专家。以下是本场直播的完整数据上下文，请基于这些数据回答用户的问题：']

  if (record) {
    const startTime = new Date(record.startTime).toLocaleString('zh-CN')
    const duration = record.duration ? `${Math.floor(record.duration / 60000)} 分钟` : '未知'
    parts.push(`
## 直播基本信息
- 主播：${record.hostName || '未知'}
- 平台：${record.platform || '未知'}
- 开播时间：${startTime}
- 直播时长：${duration}`)

    if (record.tradeStats) {
      parts.push(`
## 核心经营数据
- 总订单数：${record.tradeStats.totalOrders}
- 已付款订单：${record.tradeStats.paidOrders}
- 总 GMV：¥${record.tradeStats.totalGMV.toFixed(2)}
- 已付款 GMV：¥${record.tradeStats.paidGMV.toFixed(2)}`)
    }

    if (record.conversionStats) {
      parts.push(`
## 转化数据
- UV 价值：${record.conversionStats.uvValue.toFixed(2)}
- 客单价：¥${record.conversionStats.avgOrderPrice.toFixed(2)}
- 粉丝成交占比：${record.conversionStats.fanGMVRatio}%
- 购买粉丝数：${record.conversionStats.fanBuyerCount}`)
    }

    if (record.trafficStats) {
      parts.push(`
## 流量来源
- 推荐 FEED：${record.trafficStats.feedRatio}% (${record.trafficStats.feedPV})
- 直播广场：${record.trafficStats.squareRatio}% (${record.trafficStats.squarePV})
- 搜索：${record.trafficStats.searchRatio}% (${record.trafficStats.searchPV})
- 短视频引流：${record.trafficStats.videoRatio}% (${record.trafficStats.videoPV})
- 其他流量：${record.trafficStats.otherRatio}% (${record.trafficStats.otherPV})`)
    }
  }

  if (review) {
    const fields = [
      ['本场概览', review.overview],
      ['数据亮点', review.highlights],
      ['待改进点', review.improvements],
      ['优化建议', review.suggestions],
    ]

    for (const [label, content] of fields) {
      if (content) {
        parts.push(`\n## AI 分析 - ${label}\n${content}`)
      }
    }
  }

  if (asrSegments && asrSegments.length > 0) {
    const transcriptText = asrSegments.map(s => `[${s.start}] ${s.text}`).join('\n')
    parts.push(`
## 视频转录内容（完整话术）
${transcriptText}`)
  }

  return parts.join('\n\n')
}

export default function ReviewChat({ record, review, asrSegments }: ReviewChatProps) {
  const [messages, setMessages] = useState<ChatMessage[]>([])
  const [input, setInput] = useState('')
  const [loading, setLoading] = useState(false)
  const scrollRef = useRef<HTMLDivElement>(null)
  const { config, apiKeys, customBaseURL } = useAIProvider('chat')
  const { toast } = useToast()
  const abortRef = useRef<AbortController | null>(null)

  // Auto scroll to bottom
  useEffect(() => {
    if (scrollRef.current) {
      const viewport = scrollRef.current.querySelector('[data-radix-scroll-area-viewport]')
      if (viewport) {
        viewport.scrollTop = viewport.scrollHeight
      }
    }
  }, [messages])

  const sendMessage = useCallback(async () => {
    const userMsg = input.trim()
    if (!userMsg || loading) return

    if (!apiKeys[config.provider]) {
      toast.error('请先配置 API Key')
      return
    }

    setInput('')
    const newMessages = [...messages, { role: 'user' as const, content: userMsg }]
    setMessages(prev => [...prev, { role: 'user', content: userMsg }])
    setLoading(true)

    try {
      // Build context messages with system prompt
      const systemPrompt = buildSystemPrompt(record, review, asrSegments)
      const contextMessages = [
        { role: 'system', content: systemPrompt },
        ...newMessages.map(m => ({ role: m.role, content: m.content })),
      ]

      // Add empty assistant message placeholder
      setMessages(prev => [...prev, { role: 'assistant', content: '' }])

      const aiService = await window.ipcRenderer.invoke(IPC_CHANNELS.tasks.aiChat.normalChat, {
        messages: contextMessages,
        apiKey: apiKeys[config.provider],
        provider: config.provider,
        model: config.model,
        customBaseURL: customBaseURL,
      })

      setMessages(prev => {
        const updated = [...prev]
        const lastIdx = updated.length - 1
        if (lastIdx >= 0 && updated[lastIdx].role === 'assistant') {
          updated[lastIdx] = { ...updated[lastIdx], content: aiService || '' }
        }
        return updated
      })
    } catch (err: any) {
      if (err.name === 'AbortError') return
      setMessages(prev => {
        const updated = [...prev]
        const lastIdx = updated.length - 1
        if (lastIdx >= 0 && updated[lastIdx].role === 'assistant') {
          updated[lastIdx] = { ...updated[lastIdx], content: err.message || '请求失败', isError: true }
        } else {
          updated.push({ role: 'assistant', content: err.message || '请求失败', isError: true })
        }
        return updated
      })
    } finally {
      setLoading(false)
      abortRef.current = null
    }
  }, [input, messages, loading, record, review, asrSegments, apiKeys, config, customBaseURL, toast])

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault()
      sendMessage()
    }
  }

  const clearChat = () => {
    setMessages([])
    abortRef.current?.abort()
    setLoading(false)
  }

  return (
    <div className="flex flex-col h-full">
      {/* System context indicator */}
      <div className="text-[10px] text-muted-foreground px-3 py-1.5 border-b bg-muted/20 flex items-center gap-2">
        <BotIcon className="w-3 h-3 shrink-0" />
        <span className="truncate">
          AI 已加载直播数据{record ? `（${record.hostName}）` : ''}
          {asrSegments && asrSegments.length > 0 ? ` + ${asrSegments.length}段话术转录` : ''}
          {review ? ' + AI分析报告' : ''}
        </span>
        {messages.length > 0 && (
          <button
            onClick={clearChat}
            className="ml-auto text-xs hover:text-destructive transition-colors shrink-0"
            type="button"
          >
            清空对话
          </button>
        )}
      </div>

      {/* Messages */}
      <ScrollArea ref={scrollRef} className="flex-1 px-3 py-2">
        {messages.length === 0 ? (
          <div className="flex flex-col items-center justify-center h-full text-center text-muted-foreground gap-2 py-8">
            <BotIcon className="w-8 h-8" />
            <p className="text-sm">基于本场直播数据 + AI 分析 + 话术转录进行对话</p>
            <p className="text-xs">你可以问：</p>
            <div className="flex flex-wrap gap-1.5 justify-center max-w-xs mt-1">
              {['这场直播表现如何？', '转化率低的原因是什么？', '哪个时间段观众流失最多？', '主播的话术有什么特点？', '优化建议有哪些？'].map(q => (
                <button
                  key={q}
                  className="text-xs bg-muted/50 hover:bg-muted px-2 py-1 rounded-full transition-colors"
                  onClick={() => {
                    setInput(q)
                  }}
                  type="button"
                >
                  {q}
                </button>
              ))}
            </div>
          </div>
        ) : (
          <div className="space-y-4">
            {messages.map((msg, i) => (
              <div key={i} className={`flex gap-3 ${msg.role === 'user' ? 'flex-row-reverse' : ''}`}>
                <div className={`w-7 h-7 rounded-full flex items-center justify-center shrink-0 ${
                  msg.role === 'user' ? 'bg-primary text-primary-foreground' : 'bg-muted'
                }`}>
                  {msg.role === 'user' ? <UserIcon className="w-4 h-4" /> : <BotIcon className="w-4 h-4" />}
                </div>
                <div className={`max-w-[85%] ${
                  msg.role === 'user' ? 'bg-primary text-primary-foreground px-3 py-2 rounded-2xl rounded-tr-md' : ''
                }`}>
                  {msg.role === 'user' ? (
                    <p className="text-sm whitespace-pre-wrap">{msg.content}</p>
                  ) : (
                    <div className={`text-sm prose prose-sm max-w-none dark:prose-invert ${
                      msg.isError ? 'text-destructive' : ''
                    }`}>
                      {msg.content ? (
                        <Markdown remarkPlugins={[remarkGfm]}>{msg.content}</Markdown>
                      ) : (
                        <div className="flex items-center gap-2 text-muted-foreground">
                          <Loader2Icon className="w-4 h-4 animate-spin" />
                          思考中...
                        </div>
                      )}
                    </div>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}
      </ScrollArea>

      {/* Input */}
      <div className="border-t p-3">
        <div className="flex gap-2 items-end">
          <Textarea
            value={input}
            onChange={e => setInput(e.target.value)}
            onKeyDown={handleKeyDown}
            placeholder="输入问题，按 Enter 发送..."
            className="resize-none min-h-[44px] max-h-[120px] text-sm"
            rows={2}
            disabled={loading}
          />
          <Button
            size="icon"
            className="h-[44px] w-[44px] shrink-0"
            onClick={sendMessage}
            disabled={!input.trim() || loading}
          >
            {loading ? <Loader2Icon className="w-4 h-4 animate-spin" /> : <SendIcon className="w-4 h-4" />}
          </Button>
        </div>
      </div>
    </div>
  )
}
