import { ArrowLeftIcon, CheckCircle2Icon, DownloadIcon, ExternalLinkIcon, Loader2Icon, SparklesIcon, Trash2Icon, XCircleIcon, VideoIcon } from 'lucide-react'
import { useEffect, useState } from 'react'
import { useParams, useNavigate } from 'react-router'
import { IPC_CHANNELS } from 'shared/ipcChannels'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { ScrollArea } from '@/components/ui/scroll-area'
import { useToast } from '@/hooks/useToast'
import {
  useContentMonitor,
  platformLabels,
  platformIcons,
  type ContentMonitorRecord,
} from '@/hooks/useContentMonitor'

const PAGE_SIZE = 10

function formatTime(ts: number | undefined): string {
  if (!ts) return '-'
  const d = new Date(ts)
  const now = Date.now()
  const diff = now - ts
  if (diff < 60000) return '刚刚'
  if (diff < 3600000) return `${Math.floor(diff / 60000)} 分钟前`
  if (diff < 86400000) return `${Math.floor(diff / 3600000)} 小时前`
  if (diff < 604800000) return `${Math.floor(diff / 86400)} 天前`
  return d.toLocaleString('zh-CN', { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' })
}

export default function AnchorDetail() {
  const { id } = useParams<{ id: string }>()
  const navigate = useNavigate()
  const { toast } = useToast()

  const targets = useContentMonitor(s => s.targets)
  const target = targets.find(t => t.id === id)

  const [records, setRecords] = useState<ContentMonitorRecord[]>([])
  const [total, setTotal] = useState(0)
  const [page, setPage] = useState(0)
  const [loading, setLoading] = useState(false)
  const [downloadingId, setDownloadingId] = useState<string | null>(null)
  const [analyzingId, setAnalyzingId] = useState<string | null>(null)
  const [analysisTasks, setAnalysisTasks] = useState<Record<string, VideoTaskData>>({})

  const totalPages = Math.ceil(total / PAGE_SIZE)

  useEffect(() => {
    loadRecords(0)
  }, [id])

  useEffect(() => {
    const unsub = window.ipcRenderer.on(IPC_CHANNELS.tasks.videoTask.taskStatus, (task: VideoTaskData) => {
      setAnalysisTasks(prev => {
        const contentId = Object.entries(prev).find(([, t]) => t.id === task.id)?.[0]
        if (contentId) {
          return { ...prev, [contentId]: task }
        }
        return prev
      })
    })
    return () => { unsub?.() }
  }, [])

  async function loadRecords(offset: number) {
    if (!id) return
    setLoading(true)
    try {
      const [recordsData, count]: [any[], number] = await Promise.all([
        window.ipcRenderer.invoke(IPC_CHANNELS.tasks.contentMonitor.getRecords, { targetId: id, limit: PAGE_SIZE, offset }),
        window.ipcRenderer.invoke(IPC_CHANNELS.tasks.contentMonitor.getRecordCount, { targetId: id }),
      ])
      if (Array.isArray(recordsData)) setRecords(recordsData)
      setTotal(typeof count === 'number' ? count : 0)
      setPage(Math.floor(offset / PAGE_SIZE))

      if (Array.isArray(recordsData) && recordsData.length > 0) {
        const taskPromises = recordsData
          .filter(r => r.contentId)
          .map(async (r) => {
            try {
              const tasks: VideoTaskData[] = await window.ipcRenderer.invoke(IPC_CHANNELS.tasks.videoTask.getByFileId, r.contentId)
              return tasks.length > 0 ? { contentId: r.contentId, task: tasks[0] } : null
            } catch { return null }
          })
        const results = await Promise.all(taskPromises)
        const taskMap: Record<string, VideoTaskData> = {}
        for (const result of results) {
          if (result) { taskMap[result.contentId] = result.task }
        }
        setAnalysisTasks(taskMap)
      }
    } catch (err) {
      console.error('Failed to load records:', err)
    }
    setLoading(false)
  }

  async function handleDownload(record: ContentMonitorRecord) {
    setDownloadingId(record.id)
    try {
      const result: any = await window.ipcRenderer.invoke(IPC_CHANNELS.tasks.contentMonitor.downloadRecord, {
        recordId: record.id,
        awemeId: record.contentId,
        authorName: record.authorName,
      })
      if (result?.success && result.filePath) {
        window.ipcRenderer.invoke(IPC_CHANNELS.tasks.contentMonitor.openFolder, {
          filePath: result.filePath.replace(/[^/\\]+\.\w+$/, ''),
        })
        toast.success('视频下载完成，已打开文件夹')
      } else {
        toast.error('下载失败')
      }
    } catch {
      toast.error('下载异常')
    }
    setDownloadingId(null)
  }

  async function handleStartAnalysis(record: ContentMonitorRecord) {
    if (!record.contentId) return
    setAnalyzingId(record.id)
    try {
      const task: any = await window.ipcRenderer.invoke(IPC_CHANNELS.tasks.videoTask.create, {
        recordingId: record.contentId,
        fileId: record.contentId,
        targetId: id,
        mode: 'video_full',
      })
      setAnalysisTasks(prev => ({ ...prev, [record.contentId!]: task }))
      toast.success('视频分析已启动，可在分析详情页查看进度')
    } catch {
      toast.error('启动分析失败')
    }
    setAnalyzingId(null)
  }

  if (!target) {
    return (
      <div className="container py-8">
        <Button variant="ghost" onClick={() => navigate('/monitor/content')}>
          <ArrowLeftIcon className="mr-2 h-4 w-4" />
          返回列表
        </Button>
        <div className="flex justify-center py-12 text-muted-foreground">博主不存在</div>
      </div>
    )
  }

  return (
    <div className="container py-8 space-y-6">
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-3">
          <Button variant="ghost" size="sm" onClick={() => navigate('/monitor/content')}>
            <ArrowLeftIcon className="mr-1.5 h-4 w-4" />
            返回
          </Button>
          <span className="text-xl">{platformIcons[target.platform] || '📡'}</span>
          <div>
            <h1 className="text-xl font-bold">{target.authorName}</h1>
            <p className="text-sm text-muted-foreground">
              {platformLabels[target.platform] || target.platform}
              <span className="mx-1">·</span>
              ID: {target.authorId}
              <span className="mx-1">·</span>
              共 {total} 条内容
            </p>
          </div>
        </div>
      </div>

      <Card>
        <CardHeader className="pb-3">
          <div className="flex items-center justify-between">
            <CardTitle className="text-sm">内容列表</CardTitle>
            <div className="text-xs text-muted-foreground">按发布时间倒序排列</div>
          </div>
        </CardHeader>

        {loading ? (
          <CardContent className="py-12 flex justify-center">
            <Loader2Icon className="h-6 w-6 animate-spin text-muted-foreground" />
          </CardContent>
        ) : records.length === 0 ? (
          <CardContent className="py-12 text-center text-sm text-muted-foreground">
            暂无内容记录
          </CardContent>
        ) : (
          <>
            <ScrollArea className="max-h-[600px]">
              {records.map(record => (
                <div key={record.id} className="flex items-start gap-3 py-3 px-4 border-b last:border-b-0 hover:bg-muted/40 transition-colors">
                  {record.picUrl && (
                    <img
                      src={record.picUrl}
                      alt=""
                      className="w-16 h-16 rounded object-cover flex-shrink-0"
                      onError={e => { (e.target as HTMLImageElement).style.display = 'none' }}
                    />
                  )}
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-2">
                      <span className="text-xs font-medium text-muted-foreground">
                        {record.contentType === 'video' ? '📹' : '📄'}
                      </span>
                      <p className="text-sm font-medium truncate">{record.title || '(无标题)'}</p>
                    </div>
                    {record.description && (
                      <p className="text-xs text-muted-foreground mt-0.5 line-clamp-2">{record.description}</p>
                    )}
                    <div className="flex items-center gap-3 mt-1">
                      <span className="text-xs text-muted-foreground">{formatTime(record.publishedAt || record.createdAt)}</span>
                      {record.contentUrl && (
                        <a
                          href={record.contentUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="text-xs text-primary hover:underline inline-flex items-center gap-0.5"
                          onClick={e => e.stopPropagation()}
                        >
                          查看原文 <ExternalLinkIcon className="h-3 w-3" />
                        </a>
                      )}
                    </div>
                  </div>
                  <div className="flex items-center gap-1 flex-shrink-0">
                    {record.contentId && analysisTasks[record.contentId] && (
                      (() => {
                        const task = analysisTasks[record.contentId]
                        if (task.status === 'done') {
                          return (
                            <Button
                              variant="ghost"
                              size="sm"
                              className="h-7 text-xs px-2"
                              onClick={() => navigate(`/monitor/content/analysis/${record.contentId}`)}
                            >
                              <CheckCircle2Icon className="h-3.5 w-3.5 mr-1 text-green-500" />
                              分析详情
                            </Button>
                          )
                        }
                        if (task.status === 'processing') {
                          return (
                            <Badge variant="outline" className="text-blue-500 border-blue-500/50 bg-blue-500/5 text-xs h-6 gap-1 whitespace-nowrap">
                              <Loader2Icon className="h-3 w-3 animate-spin" />
                              分析中
                            </Badge>
                          )
                        }
                        if (task.status === 'failed') {
                          return (
                            <Badge variant="outline" className="text-red-500 border-red-500/50 bg-red-500/5 text-xs h-6 gap-1 whitespace-nowrap">
                              <XCircleIcon className="h-3 w-3" />
                              失败
                            </Badge>
                          )
                        }
                        if (task.status === 'pending') {
                          return (
                            <Badge variant="outline" className="text-muted-foreground text-xs h-6 gap-1 whitespace-nowrap">
                              <Loader2Icon className="h-3 w-3 animate-spin" />
                              等待中
                            </Badge>
                          )
                        }
                        return null
                      })()
                    )}
                    {record.contentId && !analysisTasks[record.contentId] && (
                      <Button
                        variant="ghost"
                        size="sm"
                        className="h-7 text-xs px-2"
                        title="视频分析"
                        onClick={() => handleStartAnalysis(record)}
                        disabled={analyzingId === record.id}
                      >
                        {analyzingId === record.id ? (
                          <Loader2Icon className="h-3.5 w-3.5 animate-spin" />
                        ) : (
                          <VideoIcon className="h-3.5 w-3.5" />
                        )}
                      </Button>
                    )}
                    <Button
                      variant="ghost"
                      size="sm"
                      onClick={() => handleDownload(record)}
                      disabled={downloadingId === record.id}
                      className="h-8 px-2"
                      title="下载视频"
                    >
                      {downloadingId === record.id ? (
                        <Loader2Icon className="h-4 w-4 animate-spin" />
                      ) : (
                        <DownloadIcon className="h-4 w-4" />
                      )}
                    </Button>
                  </div>
                </div>
              ))}
            </ScrollArea>

            {totalPages > 1 && (
              <div className="flex items-center justify-center gap-2 py-3 border-t">
                <Button
                  variant="outline"
                  size="sm"
                  disabled={page <= 0}
                  onClick={() => loadRecords((page - 1) * PAGE_SIZE)}
                >
                  上一页
                </Button>
                {Array.from({ length: totalPages }, (_, i) => (
                  <Button
                    key={i}
                    variant={i === page ? 'default' : 'outline'}
                    size="sm"
                    className="w-8 h-8 p-0"
                    onClick={() => loadRecords(i * PAGE_SIZE)}
                  >
                    {i + 1}
                  </Button>
                ))}
                <Button
                  variant="outline"
                  size="sm"
                  disabled={page >= totalPages - 1}
                  onClick={() => loadRecords((page + 1) * PAGE_SIZE)}
                >
                  下一页
                </Button>
              </div>
            )}
          </>
        )}
      </Card>
    </div>
  )
}
