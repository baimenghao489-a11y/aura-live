import { ArrowLeftIcon, CopyIcon, Loader2Icon, SparklesIcon, EyeIcon, CameraIcon, MicIcon, FileTextIcon, FileDownIcon } from 'lucide-react'
import { useEffect, useState } from 'react'
import { useNavigate, useParams } from 'react-router'
import Markdown from 'react-markdown'
import remarkGfm from 'remark-gfm'
import { IPC_CHANNELS } from 'shared/ipcChannels'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from '@/components/ui/tooltip'
import { useToast } from '@/hooks/useToast'

interface FrameAnalysis {
  timestampMs: number
  sceneType: string
  cameraMovement: string
  composition: string
  emotion: string
  description: string
  actions: string[]
  products: string[]
}

interface TranscriptSeg {
  startMs: number
  endMs: number
  text: string
}

interface SegmentAnalysis {
  startTime: number
  endTime: number
  frames: FrameAnalysis[]
  transcript: string | null
  aiPrompts?: {
    visual: string
    copywriting: string
    recreation: string
  }
}

interface ViralAnalysis {
  hookScore: number
  hookAnalysis: string
  pacingAnalysis: string
  emotionalArc: string
  keyViralFactors: string[]
  targetAudience: string
  contentFormula: string
  recreationBlueprint: string
}

interface FullAnalysisResult {
  segments: SegmentAnalysis[]
  transcript: { segments: TranscriptSeg[]; fullText: string }
  viralAnalysis: ViralAnalysis
  duration: number
}

function fmt(ms: number): string {
  const s = Math.floor(ms / 1000)
  const m = Math.floor(s / 60)
  const sec = s % 60
  return `${String(m).padStart(2, '0')}:${String(sec).padStart(2, '0')}`
}

export default function ContentAnalysisPage() {
  const { fileId } = useParams()
  const navigate = useNavigate()
  const { toast } = useToast()
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [summaryJson, setSummaryJson] = useState('')
  const [analysisData, setAnalysisData] = useState<FullAnalysisResult | null>(null)
  const [task, setTask] = useState<VideoTaskData | null>(null)

  useEffect(() => {
    if (!fileId) return
    loadAnalysis()
  }, [fileId])

  async function loadAnalysis() {
    if (!fileId) return
    setLoading(true)
    try {
      const tasks: VideoTaskData[] = await window.ipcRenderer.invoke(IPC_CHANNELS.tasks.videoTask.getByFileId, fileId)
      const doneTask = tasks.find(t => t.status === 'done')
      if (!doneTask) {
        setError('该内容尚未完成分析')
        return
      }
      setTask(doneTask)
      if (doneTask.reviewId) {
        const review = await window.ipcRenderer.invoke(IPC_CHANNELS.tasks.review.getReviewById, doneTask.reviewId)
        if (review?.notes) {
          try { setAnalysisData(JSON.parse(review.notes)) } catch {}
        }
        if (review?.summaryJson) {
          setSummaryJson(review.summaryJson)
        }
      }
    } catch (err) {
      setError(String(err))
    }
    setLoading(false)
  }

  async function handleCopy(text: string, label = '已复制') {
    try {
      await navigator.clipboard.writeText(text)
      toast.success(label)
    } catch {
      toast.error('复制失败')
    }
  }

  async function handleExport() {
    if (!summaryJson) return
    const title = `内容爆款分析报告_${new Date(task!.completedAt || Date.now()).toLocaleDateString('zh-CN')}`
    const content = `# ${title}\n\n${summaryJson}`
    const result = await window.ipcRenderer.invoke(IPC_CHANNELS.app.saveFileDialog, {
      defaultName: `${title}.md`,
      content,
    })
    if (result.success) {
      toast.success('报告已保存')
    }
  }

  if (loading) {
    return (
      <div className="container py-12 text-center space-y-4">
        <Loader2Icon className="h-8 w-8 animate-spin mx-auto text-muted-foreground" />
        <p className="text-muted-foreground">加载分析结果...</p>
      </div>
    )
  }

  if (error || !task) {
    return (
      <div className="container py-12">
        <div className="flex items-center gap-4 mb-8">
          <Button variant="ghost" size="icon" onClick={() => navigate(-1)}>
            <ArrowLeftIcon className="h-5 w-5" />
          </Button>
          <div>
            <h1 className="text-lg font-medium">分析结果</h1>
            <p className="text-sm text-muted-foreground">{error || '数据加载失败'}</p>
          </div>
        </div>
      </div>
    )
  }

  const viral = analysisData?.viralAnalysis
  const segments = analysisData?.segments || []
  const transcript = analysisData?.transcript

  const statCards = [
    { icon: CameraIcon, label: '片段数', value: segments.length },
    { icon: EyeIcon, label: '画面帧数', value: segments.reduce((a, s) => a + s.frames.length, 0) },
    { icon: MicIcon, label: '话术片段', value: transcript?.segments?.length || 0 },
    { icon: FileTextIcon, label: '爆款评分', value: viral ? `${viral.hookScore}/10` : '-' },
  ]

  return (
    <div className="container py-8 space-y-6">
      <div className="flex items-center gap-4">
        <Button variant="ghost" size="icon" onClick={() => navigate(-1)}>
          <ArrowLeftIcon className="h-5 w-5" />
        </Button>
        <div>
          <h1 className="text-lg font-medium">视频拉片分析</h1>
          <p className="text-xs text-muted-foreground">
            分析完成于 {task.completedAt ? new Date(task.completedAt).toLocaleString('zh-CN') : ''}
            {analysisData && ` | ${analysisData.transcript.fullText.length} 字文案 | ${segments.length} 个片段`}
          </p>
        </div>
        <div className="ml-auto flex items-center gap-2">
          {summaryJson && (
            <>
              <Button variant="outline" size="sm" onClick={() => handleCopy(summaryJson, '报告已复制')}>
                <CopyIcon className="mr-1.5 h-4 w-4" />
                复制
              </Button>
              <Button variant="outline" size="sm" onClick={handleExport}>
                <FileDownIcon className="mr-1.5 h-4 w-4" />
                导出
              </Button>
            </>
          )}
        </div>
      </div>

      <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
        {statCards.map((s, i) => (
          <Card key={i}>
            <CardContent className="py-3 text-center space-y-1">
              <s.icon className="h-4 w-4 mx-auto text-muted-foreground" />
              <div className="text-2xl font-bold">{s.value}</div>
              <div className="text-xs text-muted-foreground">{s.label}</div>
            </CardContent>
          </Card>
        ))}
      </div>

      {viral && (
        <Card>
          <CardHeader className="pb-3">
            <CardTitle className="text-sm flex items-center gap-2">
              <SparklesIcon className="h-4 w-4 text-yellow-500" />
              爆款分析
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="flex items-center gap-4">
              <div className="flex items-center gap-1">
                <span className="text-sm text-muted-foreground">钩子评分</span>
                <span className="text-2xl font-bold text-yellow-500">{viral.hookScore}</span>
                <span className="text-sm text-muted-foreground">/10</span>
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div className="space-y-2">
                <div className="text-xs font-medium text-muted-foreground">钩子分析</div>
                <p className="text-sm">{viral.hookAnalysis || '无'}</p>
              </div>
              <div className="space-y-2">
                <div className="text-xs font-medium text-muted-foreground">节奏分析</div>
                <p className="text-sm">{viral.pacingAnalysis || '无'}</p>
              </div>
              <div className="space-y-2">
                <div className="text-xs font-medium text-muted-foreground">情绪曲线</div>
                <p className="text-sm">{viral.emotionalArc || '无'}</p>
              </div>
              <div className="space-y-2">
                <div className="text-xs font-medium text-muted-foreground">目标受众</div>
                <p className="text-sm">{viral.targetAudience || '无'}</p>
              </div>
            </div>

            {viral.keyViralFactors.length > 0 && (
              <div className="space-y-2">
                <div className="text-xs font-medium text-muted-foreground">爆点因素</div>
                <div className="flex flex-wrap gap-1.5">
                  {viral.keyViralFactors.map((f, i) => (
                    <Badge key={i} variant="secondary" className="text-xs">{f}</Badge>
                  ))}
                </div>
              </div>
            )}

            <div className="space-y-2">
              <div className="text-xs font-medium text-muted-foreground">内容公式</div>
              <p className="text-sm bg-muted/50 rounded-lg p-3">{viral.contentFormula || '无'}</p>
            </div>

            {viral.recreationBlueprint && (
              <div className="space-y-2">
                <div className="text-xs font-medium text-muted-foreground">复刻指南</div>
                <div className="text-sm bg-muted/50 rounded-lg p-3 whitespace-pre-wrap">{viral.recreationBlueprint}</div>
              </div>
            )}
          </CardContent>
        </Card>
      )}

      {summaryJson && (
        <Tabs defaultValue="analysis">
          <TabsList>
            <TabsTrigger value="analysis">AI 分析</TabsTrigger>
            {segments.length > 0 && (
              <TabsTrigger value="segments">逐段拆解 ({segments.length})</TabsTrigger>
            )}
            {transcript && transcript.segments.length > 0 && (
              <TabsTrigger value="transcript">完整话术</TabsTrigger>
            )}
          </TabsList>

          <TabsContent value="analysis" className="mt-4">
            <Card>
              <CardContent className="py-4">
                <div className="prose prose-sm max-w-none dark:prose-invert">
                  <Markdown remarkPlugins={[remarkGfm]}>{summaryJson}</Markdown>
                </div>
              </CardContent>
            </Card>
          </TabsContent>

          {segments.length > 0 && (
            <TabsContent value="segments" className="mt-4 space-y-3">
              {segments.map((seg, i) => (
                <Card key={i}>
                  <CardHeader className="py-3 px-4">
                    <div className="flex items-center justify-between">
                      <div className="flex items-center gap-2">
                        <Badge variant="outline" className="font-mono text-xs">
                          {fmt(seg.startTime)} – {fmt(seg.endTime)}
                        </Badge>
                        <span className="text-xs text-muted-foreground">片段 {i + 1}</span>
                      </div>
                      {seg.aiPrompts && (
                        <TooltipProvider>
                          <Tooltip>
                            <TooltipTrigger asChild>
                              <Button variant="ghost" size="sm" className="h-6 w-6 p-0">
                                <SparklesIcon className="h-3.5 w-3.5" />
                              </Button>
                            </TooltipTrigger>
                            <TooltipContent side="left" className="text-xs max-w-[250px] space-y-2">
                              {seg.aiPrompts.visual && <p><strong>画面提示词：</strong>{seg.aiPrompts.visual}</p>}
                              {seg.aiPrompts.copywriting && <p><strong>文案提示词：</strong>{seg.aiPrompts.copywriting}</p>}
                              {seg.aiPrompts.recreation && <p><strong>复刻提示词：</strong>{seg.aiPrompts.recreation}</p>}
                            </TooltipContent>
                          </Tooltip>
                        </TooltipProvider>
                      )}
                    </div>
                  </CardHeader>
                  <CardContent className="py-2 px-4 space-y-2">
                    {seg.frames.length > 0 && (
                      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
                        {seg.frames.map((frame, fi) => (
                          <div key={fi} className="bg-muted/30 rounded p-2 text-xs space-y-1">
                            <div className="flex items-center gap-1 text-muted-foreground">
                              <CameraIcon className="h-3 w-3" />
                              <span className="font-mono">{fmt(frame.timestampMs)}</span>
                            </div>
                            <div className="flex gap-1 flex-wrap">
                              {frame.sceneType && <Badge className="text-[10px] bg-blue-500/10 text-blue-600 border-0">{frame.sceneType}</Badge>}
                              {frame.emotion && <Badge className="text-[10px] bg-yellow-500/10 text-yellow-600 border-0">{frame.emotion}</Badge>}
                              {frame.cameraMovement && <Badge className="text-[10px] bg-purple-500/10 text-purple-600 border-0">{frame.cameraMovement}</Badge>}
                            </div>
                            {frame.description && <p className="text-muted-foreground">{frame.description}</p>}
                            {frame.actions.length > 0 && (
                              <p className="text-muted-foreground/70">动作: {frame.actions.join(', ')}</p>
                            )}
                            {frame.products.length > 0 && (
                              <p className="text-muted-foreground/70">商品: {frame.products.join(', ')}</p>
                            )}
                          </div>
                        ))}
                      </div>
                    )}
                    {seg.transcript && (
                      <p className="text-xs text-muted-foreground border-t pt-2 italic">
                        "{seg.transcript}"
                      </p>
                    )}
                    {seg.aiPrompts && (seg.aiPrompts.visual || seg.aiPrompts.copywriting || seg.aiPrompts.recreation) && (
                      <div className="border-t pt-2 space-y-1">
                        <div className="flex items-center gap-2">
                          <span className="text-[10px] font-medium text-muted-foreground">AI 提示词</span>
                          <Button
                            variant="ghost"
                            size="sm"
                            className="h-5 px-1.5 text-[10px]"
                            onClick={() => handleCopy(JSON.stringify(seg.aiPrompts, null, 2), '提示词已复制')}
                          >
                            <CopyIcon className="h-2.5 w-2.5 mr-0.5" />
                            复制
                          </Button>
                        </div>
                        <div className="text-[11px] space-y-1">
                          {seg.aiPrompts.visual && (
                            <p><strong>画面：</strong>{seg.aiPrompts.visual}</p>
                          )}
                          {seg.aiPrompts.copywriting && (
                            <p><strong>文案：</strong>{seg.aiPrompts.copywriting}</p>
                          )}
                          {seg.aiPrompts.recreation && (
                            <p><strong>复刻：</strong>{seg.aiPrompts.recreation}</p>
                          )}
                        </div>
                      </div>
                    )}
                  </CardContent>
                </Card>
              ))}
            </TabsContent>
          )}

          {transcript && transcript.segments.length > 0 && (
            <TabsContent value="transcript" className="mt-4">
              <Card>
                <CardContent className="py-2">
                  <div className="divide-y max-h-[600px] overflow-y-auto">
                    {transcript.segments.map((seg, i) => (
                      <div key={i} className="flex gap-3 py-1.5 hover:bg-muted/30 px-2 rounded">
                        <span className="text-[11px] text-muted-foreground font-mono shrink-0 mt-0.5 w-[60px]">
                          {fmt(seg.startMs)}
                        </span>
                        <p className="text-xs">{seg.text}</p>
                      </div>
                    ))}
                  </div>
                </CardContent>
              </Card>
            </TabsContent>
          )}
        </Tabs>
      )}
    </div>
  )
}
