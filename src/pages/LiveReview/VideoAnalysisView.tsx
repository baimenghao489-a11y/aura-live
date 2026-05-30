import { Loader2Icon, CheckCircle2Icon, ClockIcon, XCircleIcon, MessageSquareTextIcon, ImageIcon, TrendingUpIcon, TrendingDownIcon, UsersIcon, BarChart3Icon } from 'lucide-react'
import Markdown from 'react-markdown'
import remarkGfm from 'remark-gfm'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Progress } from '@/components/ui/progress'
import { ScrollArea } from '@/components/ui/scroll-area'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'

interface AsrSegment {
  start: string
  end: string
  text: string
}

interface VisionFrame {
  time: string
  sceneType: string
  emotion: string
  description: string
  products: string[]
  actions: string[]
}

interface KeyMoment {
  type: string
  start: string
  end: string
  reason: string
  metrics: Record<string, string | number>
}

interface NotesData {
  videoAnalysis: true
  asr: { totalSegments: number; segments: AsrSegment[]; fullTextPreview: string }
  vision: { totalFrames: number; frames: VisionFrame[] }
  keyMoments: { total: number; moments: KeyMoment[] }
}

function MomentIcon({ type }: { type: string }) {
  switch (type) {
    case 'order_peak': return <TrendingUpIcon className="h-4 w-4 text-green-500" />
    case 'viewer_peak': return <UsersIcon className="h-4 w-4 text-blue-500" />
    case 'viewer_drop': return <TrendingDownIcon className="h-4 w-4 text-red-500" />
    case 'comment_burst': return <MessageSquareTextIcon className="h-4 w-4 text-purple-500" />
    default: return <BarChart3Icon className="h-4 w-4" />
  }
}

function MomentBadge({ type }: { type: string }) {
  const config: Record<string, { label: string; className: string }> = {
    order_peak: { label: '成交高峰', className: 'bg-green-500/10 text-green-600 border-green-500/30' },
    viewer_peak: { label: '在线峰值', className: 'bg-blue-500/10 text-blue-600 border-blue-500/30' },
    viewer_drop: { label: '流失拐点', className: 'bg-red-500/10 text-red-600 border-red-500/30' },
    comment_burst: { label: '互动爆发', className: 'bg-purple-500/10 text-purple-600 border-purple-500/30' },
  }
  const c = config[type] || { label: type, className: 'bg-gray-500/10 text-gray-600 border-gray-500/30' }
  return <Badge className={c.className}>{c.label}</Badge>
}

interface VideoAnalysisViewProps {
  task: VideoTaskData
  summaryJson?: string
  notesData?: NotesData | null
}

export default function VideoAnalysisView({ task, summaryJson, notesData }: VideoAnalysisViewProps) {
  if (task.status === 'pending') {
    return (
      <Card>
        <CardContent className="py-8 text-center text-muted-foreground flex items-center justify-center gap-2">
          <ClockIcon className="h-4 w-4" />
          等待分析中... 任务将在后台排队处理
        </CardContent>
      </Card>
    )
  }

  if (task.status === 'processing') {
    return (
      <Card>
        <CardContent className="py-8">
          <div className="text-center mb-4 flex items-center justify-center gap-2">
            <Loader2Icon className="h-5 w-5 animate-spin text-blue-500" />
            <span className="text-muted-foreground">分析进行中...</span>
          </div>
          <Progress value={task.progress} className="h-2" />
          <p className="text-xs text-center text-muted-foreground mt-2">进度: {task.progress}%</p>
        </CardContent>
      </Card>
    )
  }

  if (task.status === 'failed') {
    return (
      <Card className="border-red-500/30">
        <CardContent className="py-8 text-center">
          <XCircleIcon className="h-8 w-8 text-red-500 mx-auto mb-2" />
          <p className="text-sm text-red-500 mb-1">分析失败</p>
          {task.errorMessage && <p className="text-xs text-muted-foreground">{task.errorMessage}</p>}
        </CardContent>
      </Card>
    )
  }

  if (!notesData || !notesData.videoAnalysis) {
    return (
      <Card>
        <CardContent className="py-8 text-center text-muted-foreground">
          该任务的视频分析数据暂不可用
        </CardContent>
      </Card>
    )
  }

  return (
    <Tabs defaultValue="summary" className="w-full">
      <TabsList className="w-full justify-start">
        <TabsTrigger value="summary" className="text-xs">AI 分析报告</TabsTrigger>
        {notesData.keyMoments.moments.length > 0 && (
          <TabsTrigger value="timeline" className="text-xs">关键时间轴</TabsTrigger>
        )}
        {notesData.vision.frames.length > 0 && (
          <TabsTrigger value="vision" className="text-xs">画面分析</TabsTrigger>
        )}
        {notesData.asr.segments.length > 0 && (
          <TabsTrigger value="transcript" className="text-xs">完整话术</TabsTrigger>
        )}
      </TabsList>

      <TabsContent value="summary" className="mt-4 space-y-4">
        {summaryJson && (
          <Card>
            <CardContent className="py-4">
              <div className="prose prose-sm max-w-none dark:prose-invert">
                <Markdown remarkPlugins={[remarkGfm]}>{summaryJson}</Markdown>
              </div>
            </CardContent>
          </Card>
        )}
        <div className="text-xs text-muted-foreground text-center">
          分析完成于 {task.completedAt ? new Date(task.completedAt).toLocaleString('zh-CN') : ''}
          {notesData.asr.totalSegments > 0 && ` | ASR 转写 ${notesData.asr.totalSegments} 段`}
          {notesData.vision.totalFrames > 0 && ` | 画面分析 ${notesData.vision.totalFrames} 帧`}
        </div>
      </TabsContent>

      {notesData.keyMoments.moments.length > 0 && (
        <TabsContent value="timeline" className="mt-4 space-y-3">
          <div className="relative pl-8 space-y-4">
            {notesData.keyMoments.moments.map((moment, i) => (
              <div key={i} className="relative">
                <div className="absolute -left-8 top-1 w-5 h-5 rounded-full bg-muted flex items-center justify-center">
                  <MomentIcon type={moment.type} />
                </div>
                {i < notesData.keyMoments.moments.length - 1 && (
                  <div className="absolute -left-6 top-6 bottom-0 w-0.5 bg-muted" />
                )}
                <Card>
                  <CardContent className="py-3">
                    <div className="flex items-center gap-2 mb-1">
                      <MomentBadge type={moment.type} />
                      <span className="text-sm font-mono text-muted-foreground">
                        {moment.start} - {moment.end}
                      </span>
                    </div>
                    <p className="text-sm">{moment.reason}</p>
                    {Object.keys(moment.metrics).length > 0 && (
                      <div className="flex gap-3 mt-2">
                        {Object.entries(moment.metrics).map(([key, val]) => (
                          <div key={key} className="bg-muted/30 rounded px-2 py-1">
                            <div className="text-[10px] text-muted-foreground">{key}</div>
                            <div className="text-xs font-medium">{String(val)}</div>
                          </div>
                        ))}
                      </div>
                    )}
                  </CardContent>
                </Card>
              </div>
            ))}
          </div>
        </TabsContent>
      )}

      {notesData.vision.frames.length > 0 && (
        <TabsContent value="vision" className="mt-4 space-y-2">
          <ScrollArea className="h-96">
            {notesData.vision.frames.map((frame, i) => (
              <div key={i} className="flex items-start gap-3 py-2 px-3 border-b last:border-b-0 hover:bg-muted/30">
                <Badge variant="outline" className="shrink-0 font-mono text-xs mt-0.5">
                  {frame.time}
                </Badge>
                <div className="min-w-0">
                  <div className="flex items-center gap-2 flex-wrap">
                    {frame.sceneType && (
                      <Badge className="bg-blue-500/10 text-blue-600 border-blue-500/30 text-[10px]">
                        {frame.sceneType}
                      </Badge>
                    )}
                    {frame.emotion && (
                      <Badge className="bg-yellow-500/10 text-yellow-600 border-yellow-500/30 text-[10px]">
                        {frame.emotion}
                      </Badge>
                    )}
                  </div>
                  {frame.description && (
                    <p className="text-xs text-muted-foreground mt-1">{frame.description}</p>
                  )}
                  {frame.products.length > 0 && (
                    <div className="flex gap-1 mt-1 flex-wrap">
                      {frame.products.map((p, j) => (
                        <span key={j} className="text-[10px] bg-muted/50 rounded px-1.5 py-0.5">{p}</span>
                      ))}
                    </div>
                  )}
                  {frame.actions.length > 0 && (
                    <p className="text-[10px] text-muted-foreground mt-0.5">
                      动作: {frame.actions.join(' / ')}
                    </p>
                  )}
                </div>
              </div>
            ))}
          </ScrollArea>
        </TabsContent>
      )}

      {notesData.asr.segments.length > 0 && (
        <TabsContent value="transcript" className="mt-4 space-y-2">
          <Card>
            <CardHeader className="py-2">
              <CardTitle className="text-xs font-medium text-muted-foreground">
                共 {notesData.asr.totalSegments} 段话术，显示前 {notesData.asr.segments.length} 段
              </CardTitle>
            </CardHeader>
            <CardContent className="py-2">
              <ScrollArea className="h-80">
                <div className="space-y-2">
                  {notesData.asr.segments.map((seg, i) => (
                    <div key={i} className="flex gap-3 text-sm hover:bg-muted/30 rounded p-1.5 -mx-1.5">
                      <span className="text-[11px] text-muted-foreground font-mono shrink-0 mt-0.5">
                        {seg.start}
                      </span>
                      <p className="text-xs">{seg.text}</p>
                    </div>
                  ))}
                </div>
              </ScrollArea>
            </CardContent>
          </Card>
        </TabsContent>
      )}
    </Tabs>
  )
}
