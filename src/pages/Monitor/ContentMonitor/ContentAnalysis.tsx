import { ArrowLeftIcon, Loader2Icon, SparklesIcon, TrendingUpIcon, TrendingDownIcon, UsersIcon, MessageSquareTextIcon } from 'lucide-react'
import { useEffect, useState } from 'react'
import { useNavigate, useParams } from 'react-router'
import { IPC_CHANNELS } from 'shared/ipcChannels'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'

interface NotesData {
  videoAnalysis: true
  asr: { totalSegments: number; segments: { start: string; end: string; text: string }[]; fullTextPreview: string }
  vision: { totalFrames: number; frames: { time: string; sceneType: string; emotion: string; description: string; products: string[]; actions: string[] }[] }
  keyMoments: { total: number; moments: { type: string; start: string; end: string; reason: string; metrics: Record<string, string | number> }[] }
}

export default function ContentAnalysisPage() {
  const { fileId } = useParams()
  const navigate = useNavigate()
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [summaryJson, setSummaryJson] = useState('')
  const [notesData, setNotesData] = useState<NotesData | null>(null)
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
          try { setNotesData(JSON.parse(review.notes)) } catch {}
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

  if (loading) {
    return (
      <div className="container py-12 text-center">
        <Loader2Icon className="h-8 w-8 animate-spin mx-auto mb-4 text-muted-foreground" />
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

  const fmt = (ms: number) => {
    const s = Math.floor(ms / 1000)
    const m = Math.floor(s / 60)
    const sec = s % 60
    return `${String(m).padStart(2, '0')}:${String(sec).padStart(2, '0')}`
  }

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
            {notesData && ` | ${notesData.asr.totalSegments} 段话术 | ${notesData.vision.totalFrames} 帧画面`}
          </p>
        </div>
      </div>

      {/* 顶部概览卡片 */}
      {notesData && (
        <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
          <Card>
            <CardContent className="py-3 text-center">
              <div className="text-2xl font-bold">{notesData.keyMoments.moments.length}</div>
              <div className="text-xs text-muted-foreground">关键时段</div>
            </CardContent>
          </Card>
          <Card>
            <CardContent className="py-3 text-center">
              <div className="text-2xl font-bold">{notesData.vision.totalFrames}</div>
              <div className="text-xs text-muted-foreground">画面帧数</div>
            </CardContent>
          </Card>
          <Card>
            <CardContent className="py-3 text-center">
              <div className="text-2xl font-bold">{notesData.asr.totalSegments}</div>
              <div className="text-xs text-muted-foreground">话术片段</div>
            </CardContent>
          </Card>
          <Card>
            <CardContent className="py-3 text-center">
              <div className="text-2xl font-bold">
                {notesData.vision.frames.filter(f => f.products.length > 0).length}
              </div>
              <div className="text-xs text-muted-foreground">涉及商品</div>
            </CardContent>
          </Card>
        </div>
      )}

      {/* 关键时间轴 */}
      {notesData && notesData.keyMoments.moments.length > 0 && (
        <Card>
          <CardHeader className="py-3">
            <CardTitle className="text-sm">关键时间轴</CardTitle>
          </CardHeader>
          <CardContent className="py-2">
            <div className="relative pl-8 space-y-3">
              {notesData.keyMoments.moments.map((moment, i) => {
                const icons: Record<string, any> = {
                  order_peak: <TrendingUpIcon className="h-4 w-4 text-green-500" />,
                  viewer_peak: <UsersIcon className="h-4 w-4 text-blue-500" />,
                  viewer_drop: <TrendingDownIcon className="h-4 w-4 text-red-500" />,
                  comment_burst: <MessageSquareTextIcon className="h-4 w-4 text-purple-500" />,
                }
                const labels: Record<string, string> = {
                  order_peak: '成交高峰',
                  viewer_peak: '在线峰值',
                  viewer_drop: '流失拐点',
                  comment_burst: '互动爆发',
                }
                return (
                  <div key={i} className="relative">
                    <div className="absolute -left-8 top-0.5 w-5 h-5 rounded-full bg-muted flex items-center justify-center">
                      {icons[moment.type] || <SparklesIcon className="h-4 w-4" />}
                    </div>
                    {i < notesData.keyMoments.moments.length - 1 && (
                      <div className="absolute -left-6 top-5 bottom-0 w-0.5 bg-muted" />
                    )}
                    <div className="flex items-start gap-2">
                      <Badge className="text-xs shrink-0">
                        {labels[moment.type] || moment.type}
                      </Badge>
                      <span className="text-xs font-mono text-muted-foreground shrink-0 mt-0.5">
                        {moment.start}
                      </span>
                      <p className="text-xs">{moment.reason}</p>
                    </div>
                  </div>
                )
              })}
            </div>
          </CardContent>
        </Card>
      )}

      {/* 详细分析 Tab */}
      {summaryJson && (
        <Tabs defaultValue="summary">
          <TabsList>
            <TabsTrigger value="summary">AI 分析</TabsTrigger>
            {notesData?.vision && notesData.vision.frames.length > 0 && (
              <TabsTrigger value="frames">画面分析 ({notesData.vision.frames.length})</TabsTrigger>
            )}
            {notesData?.asr && notesData.asr.segments.length > 0 && (
              <TabsTrigger value="transcript">话术 ({notesData.asr.segments.length})</TabsTrigger>
            )}
          </TabsList>

          <TabsContent value="summary" className="mt-4">
            <Card>
              <CardContent className="py-4">
                <div className="prose prose-sm max-w-none dark:prose-invert">
                  <pre className="whitespace-pre-wrap text-sm font-sans">{summaryJson}</pre>
                </div>
              </CardContent>
            </Card>
          </TabsContent>

          {notesData?.vision && notesData.vision.frames.length > 0 && (
            <TabsContent value="frames" className="mt-4">
              <Card>
                <CardContent className="py-2">
                  <div className="divide-y max-h-96 overflow-y-auto">
                    {notesData.vision.frames.map((frame, i) => (
                      <div key={i} className="flex items-start gap-3 py-2">
                        <Badge variant="outline" className="shrink-0 font-mono text-xs">{frame.time}</Badge>
                        <div>
                          <div className="flex gap-1 flex-wrap">
                            {frame.sceneType && <Badge className="text-[10px] bg-blue-500/10 text-blue-600">{frame.sceneType}</Badge>}
                            {frame.emotion && <Badge className="text-[10px] bg-yellow-500/10 text-yellow-600">{frame.emotion}</Badge>}
                          </div>
                          {frame.description && <p className="text-xs text-muted-foreground mt-0.5">{frame.description}</p>}
                          {frame.products.length > 0 && (
                            <p className="text-[10px] text-muted-foreground/70 mt-0.5">商品: {frame.products.join(', ')}</p>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                </CardContent>
              </Card>
            </TabsContent>
          )}

          {notesData?.asr && notesData.asr.segments.length > 0 && (
            <TabsContent value="transcript" className="mt-4">
              <Card>
                <CardContent className="py-2">
                  <div className="divide-y max-h-96 overflow-y-auto">
                    {notesData.asr.segments.map((seg, i) => (
                      <div key={i} className="flex gap-3 py-1.5">
                        <span className="text-[11px] text-muted-foreground font-mono shrink-0 mt-0.5">{seg.start}</span>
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
