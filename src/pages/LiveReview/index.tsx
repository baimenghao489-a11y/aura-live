import {
  ArrowLeftIcon,
  SparklesIcon,
  LightbulbIcon,
  SendIcon,
  VideoIcon,
  Loader2Icon,
  CheckCircle2Icon,
  ClockIcon,
  FileDownIcon,
  CopyIcon,
  FlameIcon,
  MessageSquareTextIcon,
  BrainIcon,
  ListChecksIcon,
  FileTextIcon,
  VideoOffIcon,
  TreePineIcon,
} from 'lucide-react'
import { useEffect, useMemo, useState } from 'react'
import { useNavigate, useParams } from 'react-router'
import Markdown from 'react-markdown'
import remarkGfm from 'remark-gfm'
import { IPC_CHANNELS } from 'shared/ipcChannels'
import { Title } from '@/components/common/Title'
import VideoPlayer from '@/components/common/VideoPlayer'
import TranscribePrompt from '@/components/common/TranscribePrompt'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { ScrollArea } from '@/components/ui/scroll-area'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { useMonitorStore } from '@/hooks/useMonitor'
import { useAIProvider } from '@/hooks/useAIProvider'
import { useToast } from '@/hooks/useToast'
import MindmapView from './components/MindmapView'
import ReviewChat from './components/ReviewChat'
import VideoAnalysisView from './VideoAnalysisView'

const platformLabels: Record<MonitorPlatform, string> = {
  douyin: '抖音', buyin: '巨量百应', kuaishou: '快手', wxchannel: '视频号', taobao: '淘宝',
  bilibili: 'B站', huya: '虎牙', douyu: '斗鱼', xiaohongshu: '小红书',
}

function formatDate(ts: number) {
  return new Date(ts).toLocaleString('zh-CN')
}

function formatDuration(seconds?: number) {
  if (!seconds) return '-'
  const s = Math.floor(seconds / 1000)
  const h = Math.floor(s / 3600)
  const m = Math.floor((s % 3600) / 60)
  return h > 0 ? `${h}小时${m}分钟` : `${m}分钟`
}

export default function LiveReview() {
  const { historyId } = useParams<{ historyId: string }>()
  const navigate = useNavigate()
  const history = useMonitorStore(s => s.history)
  const aiConfig = useAIProvider('chat')
  const { toast } = useToast()

  const record = history.find(h => h.id === historyId)

  const [review, setReview] = useState<any>(null)
  const [generating, setGenerating] = useState(false)
  const [generateError, setGenerateError] = useState('')
  const [videoTasks, setVideoTasks] = useState<VideoTaskData[]>([])
  const [reviewMap, setReviewMap] = useState<Record<string, any>>({})
  const [videoUrl, setVideoUrl] = useState<string | null>(null)
  const [videoFormat, setVideoFormat] = useState<string | undefined>(undefined)
  const [recordingFileId, setRecordingFileId] = useState<string | null>(null)
  const [activeTab, setActiveTab] = useState('simple-summary')

  // Load review data
  useEffect(() => {
    if (!historyId) return
    window.ipcRenderer.invoke(IPC_CHANNELS.tasks.review.getReview, { historyId }).then((r: any) => {
      if (r) setReview(r)
    }).catch(() => {})
    loadVideoTasks()
  }, [historyId])

  // Load video recording
  useEffect(() => {
    if (!record) return
    window.ipcRenderer.invoke(IPC_CHANNELS.tasks.recording.getFiles).then((files: any[]) => {
      // Match by hostName + time proximity (±10min), or by targetId embedded in file id
      const matched = files.filter((f: any) => {
        const byHostName = f.hostName && record?.hostName && f.hostName === record.hostName
        const byTargetId = record?.targetId && f.id?.startsWith(record.targetId)
        const timeMatch = f.startTime >= (record?.startTime - 600000) && f.startTime <= (record?.startTime + 600000)
        return (byHostName || byTargetId) && timeMatch
      })
      if (matched.length > 0) {
        const file = matched[matched.length - 1]
        setRecordingFileId(file.id)
        window.ipcRenderer.invoke(IPC_CHANNELS.app.getMediaUrl, file.filePath).then((result: { url: string; format: string }) => {
          setVideoUrl(result.url)
          setVideoFormat(result.format)
        })
      }
    })
  }, [record])

  async function loadVideoTasks() {
    if (!historyId) return
    try {
      const tasks: VideoTaskData[] = await window.ipcRenderer.invoke(IPC_CHANNELS.tasks.videoTask.getByHistoryId, historyId)
      setVideoTasks(tasks)
      const reviews: Record<string, any> = {}
      for (const task of tasks) {
        if (task.reviewId) {
          try {
            const r = await window.ipcRenderer.invoke(IPC_CHANNELS.tasks.review.getReviewById, task.reviewId)
            if (r) reviews[task.id] = r
          } catch {}
        }
      }
      setReviewMap(reviews)
    } catch {}
  }

  // Extract ASR segments from video analysis for chat context
  const asrSegments = useMemo(() => {
    const segments: { start: string; text: string }[] = []
    for (const task of videoTasks) {
      const taskReview = reviewMap[task.id]
      if (!taskReview?.notes) continue
      try {
        const notesData = JSON.parse(taskReview.notes)
        if (notesData.videoAnalysis && notesData.asr?.segments) {
          segments.push(...notesData.asr.segments.map((s: any) => ({ start: s.start, text: s.text })))
        }
      } catch {}
    }
    return segments
  }, [videoTasks, reviewMap])

  if (!record) {
    return (
      <div className="container py-8">
        <Card><CardContent className="py-8 text-center text-muted-foreground">直播记录不存在</CardContent></Card>
      </div>
    )
  }

  async function handleGenerate() {
    if (!historyId) return
    setGenerating(true)
    setGenerateError('')
    try {
      const result: any = await window.ipcRenderer.invoke('tasks:review:generate' as any, {
        historyId,
        aiConfig: {
          apiKey: aiConfig.apiKeys[aiConfig.config.provider],
          provider: aiConfig.config.provider,
          model: aiConfig.config.model,
          customBaseURL: aiConfig.customBaseURL,
        },
      })
      if (result?.success) {
        setReview(result.review)
        // Switch to summary tab after generation
        setActiveTab('simple-summary')
      } else {
        setGenerateError(result?.error || '生成失败')
      }
    } catch (e: any) {
      setGenerateError(e.message || '生成失败')
    }
    setGenerating(false)
  }

  async function handleSendNotify() {
    if (!review || !record) return
    const payload: any = {
      hostName: record.hostName,
      date: formatDate(record.startTime),
      duration: formatDuration(record.duration),
      platform: platformLabels[record.platform] || record.platform,
      overview: review.overview || '暂无概览',
      gmv: record.tradeStats ? `¥${record.tradeStats.paidGMV.toFixed(2)}` : 'N/A',
      uvValue: record.conversionStats ? String(record.conversionStats.uvValue) : 'N/A',
      orders: record.tradeStats ? String(record.tradeStats.paidOrders) : 'N/A',
      viewers: 'N/A',
      highlights: [],
      suggestion: review.suggestions || '暂无建议',
    }

    let highlightMoments: any[] = []
    try { highlightMoments = JSON.parse(review.highlightMoments || '[]') } catch {}
    payload.highlights = highlightMoments.slice(0, 3).map((h: any) => h.description || h.title || '')

    await window.ipcRenderer.invoke('tasks:notifier:send' as any, { payload })
  }

  async function handleExportVideoReport(task: VideoTaskData, summaryJson: string) {
    if (!summaryJson) return
    const title = `深度复盘报告_${record?.hostName || ''}_${new Date(task.completedAt || Date.now()).toLocaleDateString('zh-CN')}`
    const content = `# ${title}\n\n${summaryJson}`
    const result = await window.ipcRenderer.invoke(IPC_CHANNELS.app.saveFileDialog, {
      defaultName: `${title}.md`,
      content,
    })
    if (result.success) {
      toast.success('报告已保存')
    }
  }

  // Get moments for highlighting
  const highlightMoments = useMemo(() => {
    try { return JSON.parse(review?.highlightMoments || '[]') } catch { return [] }
  }, [review])

  return (
    <div className="h-full flex flex-col">
      {/* Top nav bar */}
      <div className="flex items-center justify-between px-6 py-3 border-b shrink-0">
        <div className="flex items-center gap-4">
          <Button variant="ghost" size="icon" onClick={() => navigate(-1)}>
            <ArrowLeftIcon className="h-5 w-5" />
          </Button>
          <Title
            title={`直播回顾 - ${record.hostName}`}
            description={`${platformLabels[record.platform]} · ${formatDate(record.startTime)}`}
          />
        </div>
        <div className="flex items-center gap-2">
          {review && (
            <Button variant="outline" size="sm" onClick={handleSendNotify}>
              <SendIcon className="mr-2 h-4 w-4" />
              推送通知
            </Button>
          )}
          <Button size="sm" onClick={handleGenerate} disabled={generating}>
            <SparklesIcon className="mr-2 h-4 w-4" />
            {generating ? '生成中...' : review ? '重新生成' : '生成回顾'}
          </Button>
        </div>
      </div>

      {generateError && (
        <div className="px-6 py-2">
          <Card className="border-destructive/50">
            <CardContent className="py-3 text-sm text-destructive">{generateError}</CardContent>
          </Card>
        </div>
      )}

      {/* Main content: left video + right tabs */}
      <div className="flex-1 flex min-h-0">
        {/* Left: Video Player */}
        <div className="w-[40%] min-w-[400px] border-r bg-black/5 flex flex-col">
          <div className="flex-1 p-3 flex flex-col">
            {videoUrl ? (
              <div className="flex-1 relative min-h-0 rounded-lg overflow-hidden bg-black">
                <VideoPlayer
                  src={videoUrl}
                  format={videoFormat}
                  className="w-full h-full"
                />
                {recordingFileId && (
                  <TranscribePrompt fileId={recordingFileId} />
                )}
              </div>
            ) : (
              <div className="flex-1 flex flex-col items-center justify-center text-muted-foreground gap-3">
                <VideoOffIcon className="w-12 h-12" />
                <div className="text-sm">暂无录制视频</div>
              </div>
            )}

            {/* Mini data bar */}
            <div className="mt-3 grid grid-cols-2 gap-2 text-xs">
              {record.tradeStats && (
                <>
                  <div className="bg-muted/30 rounded p-2 text-center">
                    <div className="text-muted-foreground">已付款 GMV</div>
                    <div className="font-bold text-green-600">¥{record.tradeStats.paidGMV.toFixed(2)}</div>
                  </div>
                  <div className="bg-muted/30 rounded p-2 text-center">
                    <div className="text-muted-foreground">已付款订单</div>
                    <div className="font-bold">{record.tradeStats.paidOrders}</div>
                  </div>
                </>
              )}
              {record.conversionStats && (
                <>
                  <div className="bg-muted/30 rounded p-2 text-center">
                    <div className="text-muted-foreground">UV 价值</div>
                    <div className="font-bold text-blue-600">{record.conversionStats.uvValue}</div>
                  </div>
                  <div className="bg-muted/30 rounded p-2 text-center">
                    <div className="text-muted-foreground">客单价</div>
                    <div className="font-bold">¥{record.conversionStats.avgOrderPrice.toFixed(2)}</div>
                  </div>
                </>
              )}
            </div>

            {/* ASR Progress indicator */}
            {asrSegments.length > 0 && (
              <div className="mt-2 text-[10px] text-muted-foreground text-center">
                <CheckCircle2Icon className="w-3 h-3 inline mr-1 text-green-500" />
                已转录 {asrSegments.length} 段话术
              </div>
            )}
          </div>
        </div>

        {/* Right: Tabs */}
        <div className="flex-1 min-w-0">
          {!review && !generating ? (
            <div className="h-full flex items-center justify-center">
              <Card className="border-dashed max-w-md mx-4">
                <CardContent className="py-12 text-center">
                  <SparklesIcon className="mx-auto h-10 w-10 text-muted-foreground/50 mb-4" />
                  <p className="text-muted-foreground mb-4">点击上方「生成回顾」按钮，AI 将自动分析本场直播数据并生成回顾总结</p>
                  <Button onClick={handleGenerate} variant="secondary">
                    <SparklesIcon className="mr-2 h-4 w-4" />
                    开始生成
                  </Button>
                </CardContent>
              </Card>
            </div>
          ) : generating ? (
            <div className="h-full flex items-center justify-center">
              <Card className="border-dashed max-w-sm mx-4">
                <CardContent className="py-12 text-center">
                  <div className="animate-spin mx-auto h-8 w-8 border-2 border-primary border-t-transparent rounded-full mb-4" />
                  <p className="text-muted-foreground">AI 正在分析直播数据，请稍候...</p>
                </CardContent>
              </Card>
            </div>
          ) : review ? (
            <Tabs value={activeTab} onValueChange={setActiveTab} className="h-full flex flex-col">
              <div className="border-b px-4">
                <TabsList className="w-full justify-start h-10 gap-1 bg-transparent">
                  <TabsTrigger value="simple-summary" className="text-xs data-[state=active]:bg-muted">
                    <ListChecksIcon className="h-3.5 w-3.5 mr-1" />
                    简单总结
                  </TabsTrigger>
                  <TabsTrigger value="detailed-summary" className="text-xs data-[state=active]:bg-muted">
                    <FileTextIcon className="h-3.5 w-3.5 mr-1" />
                    详细总结
                  </TabsTrigger>
                  <TabsTrigger value="mindmap" className="text-xs data-[state=active]:bg-muted">
                    <TreePineIcon className="h-3.5 w-3.5 mr-1" />
                    思维导图
                  </TabsTrigger>
                  <TabsTrigger value="transcript" className="text-xs data-[state=active]:bg-muted">
                    <MessageSquareTextIcon className="h-3.5 w-3.5 mr-1" />
                    话术转录
                    {asrSegments.length > 0 && (
                      <span className="ml-1 text-[10px] text-muted-foreground">({asrSegments.length})</span>
                    )}
                  </TabsTrigger>
                  <TabsTrigger value="chat" className="text-xs data-[state=active]:bg-muted">
                    <BrainIcon className="h-3.5 w-3.5 mr-1" />
                    AI 对话
                  </TabsTrigger>
                  {videoTasks.length > 0 && (
                    <TabsTrigger value="video" className="text-xs data-[state=active]:bg-muted">
                      <VideoIcon className="h-3.5 w-3.5 mr-1" />
                      视频分析
                      {videoTasks.some(t => t.status === 'processing') && (
                        <Loader2Icon className="h-3 w-3 ml-1 animate-spin" />
                      )}
                      {videoTasks.some(t => t.status === 'done') && (
                        <CheckCircle2Icon className="h-3 w-3 ml-1 text-green-500" />
                      )}
                    </TabsTrigger>
                  )}
                </TabsList>
              </div>

              <div className="flex-1 min-h-0">
                {/* 简单总结 */}
                <TabsContent value="simple-summary" className="h-full mt-0 data-[state=active]:flex flex-col">
                  <ScrollArea className="flex-1">
                    <div className="p-4 space-y-4">
                      <Card className="border-primary/20 bg-primary/5">
                        <CardHeader className="pb-2">
                          <CardTitle className="text-sm font-medium flex items-center gap-2">
                            <SparklesIcon className="h-4 w-4 text-primary" />
                            本场概览
                          </CardTitle>
                        </CardHeader>
                        <CardContent>
                          <div className="prose prose-sm max-w-none dark:prose-invert">
                            <Markdown remarkPlugins={[remarkGfm]}>{review.overview || '暂无数据'}</Markdown>
                          </div>
                        </CardContent>
                      </Card>

                      <Card>
                        <CardHeader className="pb-2">
                          <CardTitle className="text-sm font-medium flex items-center gap-2">
                            <LightbulbIcon className="h-4 w-4 text-yellow-500" />
                            数据亮点
                          </CardTitle>
                        </CardHeader>
                        <CardContent>
                          <div className="prose prose-sm max-w-none dark:prose-invert">
                            <Markdown remarkPlugins={[remarkGfm]}>{review.highlights || '暂无数据'}</Markdown>
                          </div>
                        </CardContent>
                      </Card>

                      <div className="grid grid-cols-4 gap-3">
                        {record.tradeStats && (
                          <>
                            <div className="bg-muted/30 rounded-lg p-3 text-center">
                              <div className="text-[10px] text-muted-foreground">已付款 GMV</div>
                              <div className="text-lg font-bold text-green-600">¥{record.tradeStats.paidGMV.toFixed(2)}</div>
                            </div>
                            <div className="bg-muted/30 rounded-lg p-3 text-center">
                              <div className="text-[10px] text-muted-foreground">订单数</div>
                              <div className="text-lg font-bold">{record.tradeStats.paidOrders}</div>
                            </div>
                          </>
                        )}
                        {record.conversionStats && (
                          <>
                            <div className="bg-muted/30 rounded-lg p-3 text-center">
                              <div className="text-[10px] text-muted-foreground">UV 价值</div>
                              <div className="text-lg font-bold text-blue-600">{record.conversionStats.uvValue}</div>
                            </div>
                            <div className="bg-muted/30 rounded-lg p-3 text-center">
                              <div className="text-[10px] text-muted-foreground">客单价</div>
                              <div className="text-lg font-bold">¥{record.conversionStats.avgOrderPrice.toFixed(2)}</div>
                            </div>
                          </>
                        )}
                      </div>

                      {/* Highlight moments in summary */}
                      {highlightMoments.length > 0 && (
                        <Card>
                          <CardHeader className="pb-2">
                            <CardTitle className="text-sm font-medium flex items-center gap-2">
                              <FlameIcon className="h-4 w-4 text-orange-500" />
                              高光时刻
                            </CardTitle>
                          </CardHeader>
                          <CardContent>
                            <div className="space-y-2">
                              {highlightMoments.slice(0, 5).map((m: any, i: number) => (
                                <div key={i} className="flex items-start gap-2 text-sm p-2 rounded-lg bg-muted/20">
                                  <Badge variant="outline" className="shrink-0 text-[10px] mt-0.5">
                                    {new Date(m.timestamp).toLocaleTimeString('zh-CN')}
                                  </Badge>
                                  <div>
                                    <div className="text-xs font-medium">{m.title}</div>
                                    {m.description && <div className="text-[11px] text-muted-foreground">{m.description}</div>}
                                  </div>
                                </div>
                              ))}
                            </div>
                          </CardContent>
                        </Card>
                      )}
                    </div>
                  </ScrollArea>
                </TabsContent>

                {/* 详细总结 */}
                <TabsContent value="detailed-summary" className="h-full mt-0 data-[state=active]:flex flex-col">
                  <ScrollArea className="flex-1">
                    <div className="p-4 space-y-4">
                      {review.overview && (
                        <Card>
                          <CardHeader className="pb-2">
                            <CardTitle className="text-sm font-medium">本场概览</CardTitle>
                          </CardHeader>
                          <CardContent>
                            <div className="prose prose-sm max-w-none dark:prose-invert">
                              <Markdown remarkPlugins={[remarkGfm]}>{review.overview}</Markdown>
                            </div>
                          </CardContent>
                        </Card>
                      )}
                      {review.highlights && (
                        <Card>
                          <CardHeader className="pb-2">
                            <CardTitle className="text-sm font-medium">数据亮点</CardTitle>
                          </CardHeader>
                          <CardContent>
                            <div className="prose prose-sm max-w-none dark:prose-invert">
                              <Markdown remarkPlugins={[remarkGfm]}>{review.highlights}</Markdown>
                            </div>
                          </CardContent>
                        </Card>
                      )}
                      {review.improvements && (
                        <Card>
                          <CardHeader className="pb-2">
                            <CardTitle className="text-sm font-medium">待改进点</CardTitle>
                          </CardHeader>
                          <CardContent>
                            <div className="prose prose-sm max-w-none dark:prose-invert">
                              <Markdown remarkPlugins={[remarkGfm]}>{review.improvements}</Markdown>
                            </div>
                          </CardContent>
                        </Card>
                      )}
                      {review.suggestions && (
                        <Card>
                          <CardHeader className="pb-2">
                            <CardTitle className="text-sm font-medium">优化建议</CardTitle>
                          </CardHeader>
                          <CardContent>
                            <div className="prose prose-sm max-w-none dark:prose-invert">
                              <Markdown remarkPlugins={[remarkGfm]}>{review.suggestions}</Markdown>
                            </div>
                          </CardContent>
                        </Card>
                      )}
                      {review.metricsTable && (
                        <Card>
                          <CardHeader className="pb-2">
                            <CardTitle className="text-sm font-medium">核心指标</CardTitle>
                          </CardHeader>
                          <CardContent>
                            <div className="prose prose-sm max-w-none dark:prose-invert">
                              <Markdown remarkPlugins={[remarkGfm]}>{review.metricsTable}</Markdown>
                            </div>
                          </CardContent>
                        </Card>
                      )}
                      {review.summaryJson && !review.overview && !review.highlights && (
                        <Card>
                          <CardContent className="py-4">
                            <div className="prose prose-sm max-w-none dark:prose-invert">
                              <Markdown remarkPlugins={[remarkGfm]}>{review.summaryJson}</Markdown>
                            </div>
                          </CardContent>
                        </Card>
                      )}
                    </div>
                  </ScrollArea>
                </TabsContent>

                {/* 思维导图 */}
                <TabsContent value="mindmap" className="h-full mt-0 data-[state=active]:flex flex-col">
                  <MindmapView review={review} record={record} />
                </TabsContent>

                {/* 话术转录 */}
                <TabsContent value="transcript" className="h-full mt-0 data-[state=active]:flex flex-col">
                  <ScrollArea className="flex-1">
                    {asrSegments.length === 0 ? (
                      <div className="h-full flex items-center justify-center">
                        <div className="text-center text-muted-foreground py-12">
                          <MessageSquareTextIcon className="mx-auto h-8 w-8 mb-3 opacity-50" />
                          <p className="text-sm">暂无话术转录数据</p>
                          <p className="text-xs mt-1">需要先创建并完成视频分析任务</p>
                        </div>
                      </div>
                    ) : (
                      <div className="p-4 space-y-1.5">
                        {asrSegments.map((seg, i) => (
                          <div key={i} className="flex gap-3 text-sm hover:bg-muted/30 rounded-lg p-2 transition-colors">
                            <span className="text-[11px] text-muted-foreground font-mono shrink-0 mt-0.5 w-14 text-right">
                              {seg.start}
                            </span>
                            <p className="text-xs leading-relaxed">{seg.text}</p>
                          </div>
                        ))}
                      </div>
                    )}
                  </ScrollArea>
                </TabsContent>

                {/* AI 对话 */}
                <TabsContent value="chat" className="h-full mt-0 data-[state=active]:flex flex-col">
                  <ReviewChat record={record} review={review} asrSegments={asrSegments} />
                </TabsContent>

                {/* 视频分析 */}
                <TabsContent value="video" className="h-full mt-0 data-[state=active]:flex flex-col">
                  <ScrollArea className="flex-1">
                    <div className="p-4 space-y-4">
                      {videoTasks.length === 0 ? (
                        <Card>
                          <CardContent className="py-8 text-center text-muted-foreground">
                            暂无视频分析任务
                          </CardContent>
                        </Card>
                      ) : (
                        videoTasks.map(task => {
                          const taskReview = reviewMap[task.id]
                          let notesData = null
                          let summaryJson = ''
                          if (taskReview?.notes) {
                            try { notesData = JSON.parse(taskReview.notes) } catch {}
                          }
                          if (taskReview?.summaryJson) {
                            summaryJson = taskReview.summaryJson
                          }
                          return (
                            <Card key={task.id}>
                              <CardHeader className="pb-2">
                                <div className="flex items-center justify-between">
                                  <CardTitle className="text-sm font-medium flex items-center gap-2">
                                    <VideoIcon className="h-4 w-4" />
                                    {task.mode === 'video_full' ? '视频+数据复盘' : '仅数据复盘'}
                                  </CardTitle>
                                  <div className="flex items-center gap-2">
                                    {task.status === 'done' && summaryJson && (
                                      <>
                                        <Button
                                          variant="ghost"
                                          size="sm"
                                          className="h-7 text-xs gap-1"
                                          onClick={() => {
                                            navigator.clipboard.writeText(summaryJson)
                                            toast.success('报告已复制')
                                          }}
                                        >
                                          <CopyIcon className="h-3.5 w-3.5" />
                                          复制
                                        </Button>
                                        <Button
                                          variant="ghost"
                                          size="sm"
                                          className="h-7 text-xs gap-1"
                                          onClick={() => handleExportVideoReport(task, summaryJson)}
                                        >
                                          <FileDownIcon className="h-3.5 w-3.5" />
                                          导出
                                        </Button>
                                      </>
                                    )}
                                    {task.status === 'done' && (
                                      <Badge className="bg-green-500/10 text-green-600 border-green-500/30">
                                        <CheckCircle2Icon className="h-3 w-3 mr-1" />
                                        已完成
                                      </Badge>
                                    )}
                                    {task.status === 'processing' && (
                                      <Badge className="bg-blue-500/10 text-blue-600 border-blue-500/30">
                                        <Loader2Icon className="h-3 w-3 mr-1 animate-spin" />
                                        分析中
                                      </Badge>
                                    )}
                                    {task.status === 'failed' && (
                                      <Badge className="bg-red-500/10 text-red-600 border-red-500/30">
                                        <ClockIcon className="h-3 w-3 mr-1" />
                                        失败
                                      </Badge>
                                    )}
                                    {task.status === 'pending' && (
                                      <Badge variant="outline" className="text-muted-foreground">
                                        <ClockIcon className="h-3 w-3 mr-1" />
                                        等待中
                                      </Badge>
                                    )}
                                  </div>
                                </div>
                              </CardHeader>
                              <CardContent>
                                <VideoAnalysisView
                                  task={task}
                                  summaryJson={summaryJson}
                                  notesData={notesData}
                                />
                              </CardContent>
                            </Card>
                          )
                        })
                      )}
                    </div>
                  </ScrollArea>
                </TabsContent>
              </div>
            </Tabs>
          ) : null}
        </div>
      </div>
    </div>
  )
}
