import { Loader2Icon, MicIcon, CheckCircle2Icon, AlertTriangleIcon, ChevronDownIcon } from 'lucide-react'
import { useEffect, useState, useCallback, useRef } from 'react'
import { Button } from '@/components/ui/button'
import { useToast } from '@/hooks/useToast'
import { IPC_CHANNELS } from 'shared/ipcChannels'

interface TranscriptionInfo {
  transcription: WhisperResult | null
  progress: TranscriptionProgress | null
}

interface TranscribePromptProps {
  fileId: string
  onTranscriptionComplete?: (result: WhisperResult) => void
}

export default function TranscribePrompt({ fileId, onTranscriptionComplete }: TranscribePromptProps) {
  const [info, setInfo] = useState<TranscriptionInfo | null>(null)
  const [starting, setStarting] = useState(false)
  const [expanded, setExpanded] = useState(false)
  const pollingRef = useRef<ReturnType<typeof setInterval> | null>(null)
  const { toast } = useToast()

  const loadStatus = useCallback(async () => {
    try {
      const result: TranscriptionInfo = await window.ipcRenderer.invoke(
        IPC_CHANNELS.tasks.recording.getTranscription,
        fileId,
      )
      setInfo(result)
      if (result.transcription) {
        onTranscriptionComplete?.(result.transcription)
      }
      return result
    } catch (err: any) {
      console.error('[TranscribePrompt] loadStatus 失败:', err)
      return null
    }
  }, [fileId, onTranscriptionComplete])

  useEffect(() => {
    loadStatus()
  }, [fileId])

  const startTranscription = async () => {
    setStarting(true)
    try {
      const result: { success: boolean; error?: string } = await window.ipcRenderer.invoke(
        IPC_CHANNELS.tasks.recording.startTranscription,
        fileId,
      )
      if (result.success) {
        // Start polling progress every 2 seconds until done or failed
        const timer = setInterval(async () => {
          const updated = await loadStatus()
          if (!updated) {
            clearInterval(timer)
            return
          }
          if (updated.progress?.status === 'done') {
            clearInterval(timer)
          } else if (updated.progress?.status === 'failed') {
            clearInterval(timer)
            toast.error(`转录失败: ${updated.progress.message}`)
          }
        }, 2000)
        pollingRef.current = timer
      } else {
        toast.error(result.error || '转录启动失败')
        loadStatus()
      }
    } catch (err: any) {
      console.error('[TranscribePrompt] startTranscription 失败:', err)
      toast.error(`转录启动异常: ${err.message || '未知错误'}`)
    }
    setStarting(false)
  }

  useEffect(() => {
    return () => {
      if (pollingRef.current) clearInterval(pollingRef.current)
    }
  }, [])

  if (!info) return null

  if (info.transcription) {
    return (
      <div className="absolute top-2 left-2 z-10">
        <div className="flex items-center gap-1 bg-green-600/90 text-white text-[10px] px-2 py-0.5 rounded-full shadow">
          <CheckCircle2Icon className="w-3 h-3" />
          <span>已转录 {info.transcription.segments.length} 段</span>
        </div>
      </div>
    )
  }

  if (info.progress?.status === 'transcribing') {
    return (
      <div className="absolute inset-0 z-10 flex flex-col items-center justify-center bg-black/40">
        <div className="bg-card/95 backdrop-blur rounded-xl p-4 max-w-xs text-center shadow-xl border">
          <Loader2Icon className="w-8 h-8 animate-spin mx-auto mb-2 text-primary" />
          <p className="text-sm font-medium mb-1">正在转录视频...</p>
          <p className="text-xs text-muted-foreground mb-2">{info.progress.message}</p>
          <div className="w-full bg-muted rounded-full h-1.5 overflow-hidden">
            <div
              className="h-full bg-primary rounded-full transition-all duration-500"
              style={{ width: `${info.progress.progress}%` }}
            />
          </div>
          <p className="text-[10px] text-muted-foreground mt-1">{info.progress.progress}%</p>
        </div>
      </div>
    )
  }

  if (info.progress?.status === 'failed') {
    return (
      <div className="absolute top-2 left-2 z-10">
        <button
          className="flex items-center gap-1 bg-destructive/90 text-white text-[10px] px-2 py-0.5 rounded-full shadow hover:bg-destructive transition-colors"
          onClick={startTranscription}
          disabled={starting}
          type="button"
        >
          <AlertTriangleIcon className="w-3 h-3" />
          <span>转录失败，点击重试</span>
        </button>
      </div>
    )
  }

  return (
    <div className="absolute top-2 left-2 right-2 z-10">
      <div
        className={`bg-gradient-to-r from-primary/90 to-primary/70 backdrop-blur rounded-lg shadow-lg border border-primary/20 transition-all cursor-pointer ${
          expanded ? '' : 'hover:from-primary/80 hover:to-primary/60'
        }`}
        onClick={() => setExpanded(!expanded)}
        role="button"
        tabIndex={0}
      >
        <div className="flex items-center justify-between px-3 py-2">
          <div className="flex items-center gap-2 min-w-0">
            <MicIcon className="w-4 h-4 text-white shrink-0" />
            <span className="text-xs font-medium text-white truncate">
              转录视频，AI 分析更透彻
            </span>
          </div>
          <ChevronDownIcon
            className={`w-3.5 h-3.5 text-white/70 transition-transform shrink-0 ${
              expanded ? 'rotate-180' : ''
            }`}
          />
        </div>

        {expanded && (
          <div className="px-3 pb-3 pt-1 border-t border-white/10">
            <p className="text-[11px] text-white/80 mb-2 leading-relaxed">
              将直播视频语音转为文字后，AI 可以结合话术内容和经营数据进行深度分析，包括：
            </p>
            <ul className="text-[10px] text-white/70 space-y-0.5 mb-3 list-disc list-inside">
              <li>话术节奏与转化率关联分析</li>
              <li>主播话术亮点与改进建议</li>
              <li>观众互动高峰与内容关联</li>
              <li>支持 AI 对话问答（基于完整转录）</li>
            </ul>
            <Button
              size="sm"
              variant="secondary"
              className="w-full h-8 text-xs gap-1.5"
              onClick={e => {
                e.stopPropagation()
                startTranscription()
              }}
              disabled={starting}
            >
              {starting ? (
                <Loader2Icon className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <MicIcon className="w-3.5 h-3.5" />
              )}
              {starting ? '开始转录...' : '开始转录'}
            </Button>
          </div>
        )}
      </div>
    </div>
  )
}
