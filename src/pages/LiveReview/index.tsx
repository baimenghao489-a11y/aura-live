import { ArrowLeftIcon, SparklesIcon, BarChart3Icon, LightbulbIcon, SendIcon, VideoIcon, Loader2Icon, CheckCircle2Icon, ClockIcon, FileDownIcon, CopyIcon } from 'lucide-react'
import { useEffect, useState } from 'react'
import { useNavigate, useParams } from 'react-router'
import Markdown from 'react-markdown'
import remarkGfm from 'remark-gfm'
import { IPC_CHANNELS } from 'shared/ipcChannels'
import { Title } from '@/components/common/Title'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { useMonitorStore } from '@/hooks/useMonitor'
import { useAIProvider } from '@/hooks/useAIProvider'
import { useToast } from '@/hooks/useToast'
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

  useEffect(() => {
    if (!historyId) return
    window.ipcRenderer.invoke(IPC_CHANNELS.tasks.review.getReview, { historyId }).then((r: any) => {
      if (r) setReview(r)
    }).catch(() => {})
    loadVideoTasks()
  }, [historyId])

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

  return (
    <div className="container py-8 space-y-6">
      <div className="flex items-center justify-between">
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
        <Card className="border-destructive/50">
          <CardContent className="py-4 text-sm text-destructive">{generateError}</CardContent>
        </Card>
      )}

      <Card>
        <CardHeader className="pb-2">
          <CardTitle className="text-sm font-medium">基本信息</CardTitle>
        </CardHeader>
        <CardContent>
          <div className="grid grid-cols-2 md:grid-cols-4 gap-4 text-sm">
            <div>
              <div className="text-muted-foreground text-xs">主播</div>
              <div className="font-medium">{record.hostName}</div>
            </div>
            <div>
              <div className="text-muted-foreground text-xs">平台</div>
              <div className="font-medium">{platformLabels[record.platform]}</div>
            </div>
            <div>
              <div className="text-muted-foreground text-xs">开播时间</div>
              <div className="font-medium">{formatDate(record.startTime)}</div>
            </div>
            <div>
              <div className="text-muted-foreground text-xs">直播时长</div>
              <div className="font-medium">{formatDuration(record.duration)}</div>
            </div>
          </div>
        </CardContent>
      </Card>

      {!review && !generating && (
        <Card className="border-dashed">
          <CardContent className="py-12 text-center">
            <SparklesIcon className="mx-auto h-10 w-10 text-muted-foreground/50 mb-4" />
            <p className="text-muted-foreground mb-4">点击上方「生成回顾」按钮，AI 将自动分析本场直播数据并生成回顾总结</p>
            <Button onClick={handleGenerate} variant="secondary">
              <SparklesIcon className="mr-2 h-4 w-4" />
              开始生成
            </Button>
          </CardContent>
        </Card>
      )}

      {review && (
        <Tabs defaultValue="summary" className="w-full">
          <TabsList>
            <TabsTrigger value="summary">
              <SparklesIcon className="h-4 w-4" />
              AI 总结
            </TabsTrigger>
            <TabsTrigger value="data">
              <BarChart3Icon className="h-4 w-4" />
              数据看板
            </TabsTrigger>
            <TabsTrigger value="highlights">
              <LightbulbIcon className="h-4 w-4" />
              高光片段
            </TabsTrigger>
            <TabsTrigger value="video" disabled={videoTasks.length === 0}>
              <VideoIcon className="h-4 w-4" />
              视频分析
              {videoTasks.some(t => t.status === 'processing') && (
                <Loader2Icon className="h-3 w-3 ml-1 animate-spin" />
              )}
              {videoTasks.some(t => t.status === 'done') && (
                <CheckCircle2Icon className="h-3 w-3 ml-1 text-green-500" />
              )}
            </TabsTrigger>
          </TabsList>

          <TabsContent value="summary" className="mt-4 space-y-4">
            {review.overview && (
              <Card>
                <CardHeader className="pb-2"><CardTitle className="text-sm font-medium">本场概览</CardTitle></CardHeader>
                <CardContent><Markdown remarkPlugins={[remarkGfm]}>{review.overview}</Markdown></CardContent>
              </Card>
            )}
            {review.highlights && (
              <Card>
                <CardHeader className="pb-2"><CardTitle className="text-sm font-medium">数据亮点</CardTitle></CardHeader>
                <CardContent><Markdown remarkPlugins={[remarkGfm]}>{review.highlights}</Markdown></CardContent>
              </Card>
            )}
            {review.improvements && (
              <Card>
                <CardHeader className="pb-2"><CardTitle className="text-sm font-medium">待改进点</CardTitle></CardHeader>
                <CardContent><Markdown remarkPlugins={[remarkGfm]}>{review.improvements}</Markdown></CardContent>
              </Card>
            )}
            {review.suggestions && (
              <Card>
                <CardHeader className="pb-2"><CardTitle className="text-sm font-medium">优化建议</CardTitle></CardHeader>
                <CardContent><Markdown remarkPlugins={[remarkGfm]}>{review.suggestions}</Markdown></CardContent>
              </Card>
            )}
          </TabsContent>

          <TabsContent value="data" className="mt-4">
            <div className="grid grid-cols-2 md:grid-cols-4 gap-4 mb-6">
              {record.tradeStats && (
                <>
                  <Card>
                    <CardContent className="pt-6 text-center">
                      <div className="text-2xl font-bold text-blue-600">¥{record.tradeStats.paidGMV.toFixed(2)}</div>
                      <div className="text-xs text-muted-foreground mt-1">已付款 GMV</div>
                    </CardContent>
                  </Card>
                  <Card>
                    <CardContent className="pt-6 text-center">
                      <div className="text-2xl font-bold text-green-600">{record.tradeStats.paidOrders}</div>
                      <div className="text-xs text-muted-foreground mt-1">已付款订单</div>
                    </CardContent>
                  </Card>
                  <Card>
                    <CardContent className="pt-6 text-center">
                      <div className="text-2xl font-bold text-purple-600">{record.tradeStats.totalOrders}</div>
                      <div className="text-xs text-muted-foreground mt-1">总订单数</div>
                    </CardContent>
                  </Card>
                </>
              )}
              {record.conversionStats && (
                <Card>
                  <CardContent className="pt-6 text-center">
                    <div className="text-2xl font-bold text-orange-600">{record.conversionStats.uvValue}</div>
                    <div className="text-xs text-muted-foreground mt-1">UV 价值</div>
                  </CardContent>
                </Card>
              )}
            </div>

            {record.trafficStats && (
              <Card>
                <CardHeader className="pb-2"><CardTitle className="text-sm font-medium">流量来源</CardTitle></CardHeader>
                <CardContent>
                  <div className="grid grid-cols-2 md:grid-cols-5 gap-4">
                    {[
                      { label: '推荐FEED', value: record.trafficStats.feedRatio, color: 'text-blue-600' },
                      { label: '直播广场', value: record.trafficStats.squareRatio, color: 'text-purple-600' },
                      { label: '搜索', value: record.trafficStats.searchRatio, color: 'text-orange-600' },
                      { label: '短视频', value: record.trafficStats.videoRatio, color: 'text-green-600' },
                      { label: '其他', value: record.trafficStats.otherRatio, color: 'text-gray-600' },
                    ].map(item => (
                      <div key={item.label} className="text-center p-3 bg-muted/30 rounded-lg">
                        <div className={`text-lg font-bold ${item.color}`}>{item.value}%</div>
                        <div className="text-xs text-muted-foreground mt-1">{item.label}</div>
                      </div>
                    ))}
                  </div>
                </CardContent>
              </Card>
            )}

            {record.tradeStats && record.tradeStats.productStats && record.tradeStats.productStats.length > 0 && (
              <Card className="mt-4">
                <CardHeader className="pb-2"><CardTitle className="text-sm font-medium">商品销售排行</CardTitle></CardHeader>
                <CardContent>
                  <div className="space-y-3">
                    {[...record.tradeStats!.productStats]
                      .sort((a, b) => b.paidAmount - a.paidAmount)
                      .slice(0, 10)
                      .map((p, i) => (
                        <div key={p.productId} className="flex items-center justify-between">
                          <div className="flex items-center gap-3">
                            <Badge variant="secondary" className="text-xs">{i + 1}</Badge>
                            <span className="text-sm truncate max-w-[300px]">{p.productTitle}</span>
                          </div>
                          <div className="text-sm text-right">
                            <div className="font-medium">¥{p.paidAmount.toFixed(2)}</div>
                            <div className="text-xs text-muted-foreground">{p.paidQuantity}单</div>
                          </div>
                        </div>
                      ))}
                  </div>
                </CardContent>
              </Card>
            )}
          </TabsContent>

          <TabsContent value="highlights" className="mt-4">
            {(() => {
              let moments: any[] = []
              try { moments = JSON.parse(review.highlightMoments || '[]') } catch {}
              if (moments.length === 0) {
                return (
                  <Card>
                    <CardContent className="py-8 text-center text-muted-foreground">
                      暂无高光片段数据
                    </CardContent>
                  </Card>
                )
              }
              return (
                <div className="space-y-4">
                  {moments.map((m: any, i: number) => (
                    <Card key={i}>
                      <CardHeader className="pb-2">
                        <div className="flex items-center justify-between">
                          <CardTitle className="text-sm font-medium flex items-center gap-2">
                            <LightbulbIcon className="h-4 w-4 text-yellow-500" />
                            {m.title}
                          </CardTitle>
                          <Badge variant="outline">
                            {new Date(m.timestamp).toLocaleTimeString('zh-CN')}
                          </Badge>
                        </div>
                      </CardHeader>
                      <CardContent>
                        <p className="text-sm text-muted-foreground mb-3">{m.description}</p>
                        {m.metrics && (
                          <div className="flex gap-4">
                            {m.metrics.map((metric: any, j: number) => (
                              <div key={j} className="bg-muted/30 rounded-lg px-3 py-2">
                                <div className="text-xs text-muted-foreground">{metric.label}</div>
                                <div className="font-medium">{metric.value}</div>
                              </div>
                            ))}
                          </div>
                        )}
                        {m.recordingOffset !== undefined && (
                          <div className="mt-2 text-xs text-muted-foreground">
                            录制偏移: {Math.floor(m.recordingOffset / 1000)}秒
                          </div>
                        )}
                      </CardContent>
                    </Card>
                  ))}
                </div>
              )
            })()}
          </TabsContent>

          <TabsContent value="video" className="mt-4 space-y-4">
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
          </TabsContent>
        </Tabs>
      )}

      {generating && (
        <Card className="border-dashed">
          <CardContent className="py-12 text-center">
            <div className="animate-spin mx-auto h-8 w-8 border-2 border-primary border-t-transparent rounded-full mb-4" />
            <p className="text-muted-foreground">AI 正在分析直播数据，请稍候...</p>
          </CardContent>
        </Card>
      )}
    </div>
  )
}
