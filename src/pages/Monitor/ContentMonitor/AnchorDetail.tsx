import { ArrowLeftIcon, CheckCircle2Icon, DownloadIcon, ExternalLinkIcon, Loader2Icon, RotateCwIcon, XCircleIcon, BotIcon, PlayIcon } from 'lucide-react'
import React, { useEffect, useState } from 'react'
import { useParams, useNavigate } from 'react-router'
import { IPC_CHANNELS } from 'shared/ipcChannels'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent } from '@/components/ui/card'
import { ScrollArea } from '@/components/ui/scroll-area'
import { useToast } from '@/hooks/useToast'
import {
  useContentMonitor,
  platformLabels,
  platformIcons,
  type ContentMonitorRecord,
} from '@/hooks/useContentMonitor'

const PAGE_SIZE = 20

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
  const [analysisTasks, setAnalysisTasks] = useState<Record<string, VideoTaskData>>({})

  const totalPages = Math.ceil(total / PAGE_SIZE)

  useEffect(() => {
    loadRecords(0)
  }, [id])

  useEffect(() => {
    const unsub = window.ipcRenderer.on(IPC_CHANNELS.tasks.videoTask.taskStatus, (task: any) => {
      setAnalysisTasks(prev => {
        const contentId = Object.entries(prev).find(([, t]) => t.id === task.id)?.[0]
        if (contentId) {
          const prevTask = prev[contentId]
          if (prevTask.status !== 'done' && task.status === 'done') {
            setTimeout(() => toast.success('视频分析完成'), 300)
          }
          if (prevTask.status !== 'failed' && task.status === 'failed') {
            setTimeout(() => toast.error(`视频分析失败: ${task.errorMessage || '未知错误'}`), 300)
          }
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
      const [recordsData, count] = await Promise.all([
        window.ipcRenderer.invoke(IPC_CHANNELS.tasks.contentMonitor.getRecords, { targetId: id, limit: PAGE_SIZE, offset }),
        window.ipcRenderer.invoke(IPC_CHANNELS.tasks.contentMonitor.getRecordCount, { targetId: id }),
      ]) as [any[], number]
      if (Array.isArray(recordsData)) setRecords(recordsData)
      setTotal(typeof count === 'number' ? count : 0)
      setPage(Math.floor(offset / PAGE_SIZE))

      // Load task statuses
      if (Array.isArray(recordsData)) {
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
          if (result) taskMap[result.contentId] = result.task
        }
        setAnalysisTasks(taskMap)
      }
    } catch (err) {
      console.error('Failed to load records:', err)
    }
    setLoading(false)
  }

  async function handleStartAnalysis(record: ContentMonitorRecord) {
    if (!record.contentId || !id) return
    setDownloadingId(record.id)
    try {
      const result: any = await window.ipcRenderer.invoke(IPC_CHANNELS.tasks.contentMonitor.startVideoAnalysis, {
        awemeId: record.contentId,
        authorName: record.authorName,
        targetId: id,
        title: record.title,
      })
      if (result?.success && result.task) {
        setAnalysisTasks(prev => ({ ...prev, [record.contentId!]: result.task }))
        toast.success('视频分析已启动')
      } else {
        toast.error(result?.error || '启动分析失败')
      }
    } catch {
      toast.error('启动分析异常')
    }
    setDownloadingId(null)
  }

  function getTaskStatus(record: ContentMonitorRecord): { status: string; progress?: number } | null {
    if (!record.contentId) return null
    const task = analysisTasks[record.contentId]
    if (!task) return null
    return { status: task.status, progress: task.progress }
  }

  function handleViewDetail(record: ContentMonitorRecord) {
    navigate(`/monitor/content/${id}/detail/${record.id}`)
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
    <div className="h-full flex flex-col">
      {/* Header */}
      <div className="flex items-center justify-between px-6 py-4 border-b shrink-0">
        <div className="flex items-center gap-3 min-w-0">
          <Button variant="ghost" size="sm" onClick={() => navigate('/monitor/content')}>
            <ArrowLeftIcon className="mr-1.5 h-4 w-4" />
            返回
          </Button>
          <span className="text-lg">{platformIcons[target.platform] || '📡'}</span>
          <div className="min-w-0">
            <h1 className="text-lg font-bold truncate">{target.authorName}</h1>
            <p className="text-xs text-muted-foreground">
              {platformLabels[target.platform] || target.platform}
              <span className="mx-1">·</span>
              {total} 条内容
            </p>
          </div>
        </div>
      </div>

      {/* Content list */}
      <div className="flex-1 min-h-0">
        {loading ? (
          <div className="h-full flex items-center justify-center">
            <Loader2Icon className="h-5 w-5 animate-spin text-muted-foreground" />
          </div>
        ) : records.length === 0 ? (
          <div className="h-full flex items-center justify-center text-sm text-muted-foreground">
            暂无内容记录
          </div>
        ) : (
          <div className="h-full flex flex-col">
            <ScrollArea className="flex-1">
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-3 p-4">
                {records.map(record => {
                  const taskStatus = getTaskStatus(record)
                  return (
                    <Card
                      key={record.id}
                      className="overflow-hidden cursor-pointer hover:shadow-md transition-shadow group"
                      onClick={() => handleViewDetail(record)}
                    >
                      {/* Thumbnail */}
                      <div className="aspect-video bg-muted relative overflow-hidden">
                        {record.picUrl ? (
                          <img
                            src={record.picUrl}
                            alt=""
                            className="w-full h-full object-cover"
                            onError={e => { (e.target as HTMLImageElement).style.display = 'none' }}
                          />
                        ) : (
                          <div className="w-full h-full flex items-center justify-center text-3xl text-muted-foreground/40">
                            🎬
                          </div>
                        )}
                        {/* Play overlay on hover */}
                        <div className="absolute inset-0 bg-black/0 group-hover:bg-black/30 transition-colors flex items-center justify-center">
                          <PlayIcon className="h-8 w-8 text-white opacity-0 group-hover:opacity-90 transition-opacity" />
                        </div>
                        {/* Analysis badge */}
                        {taskStatus && (
                          <div className="absolute top-2 right-2">
                            {taskStatus.status === 'done' && (
                              <Badge className="text-[10px] bg-green-500/80 text-white border-0 h-5">
                                <CheckCircle2Icon className="h-2.5 w-2.5 mr-1" />
                                已分析
                              </Badge>
                            )}
                            {taskStatus.status === 'processing' && (
                              <Badge className="text-[10px] bg-blue-500/80 text-white border-0 h-5">
                                <Loader2Icon className="h-2.5 w-2.5 animate-spin mr-1" />
                                {taskStatus.progress || 0}%
                              </Badge>
                            )}
                            {taskStatus.status === 'failed' && (
                              <Badge className="text-[10px] bg-red-500/80 text-white border-0 h-5">
                                <XCircleIcon className="h-2.5 w-2.5 mr-1" />
                                失败
                              </Badge>
                            )}
                          </div>
                        )}
                      </div>

                      {/* Info */}
                      <CardContent className="p-3 space-y-1.5">
                        <p className="text-sm font-medium leading-snug line-clamp-2">{record.title || '(无标题)'}</p>
                        {record.description && (
                          <p className="text-xs text-muted-foreground line-clamp-1">{record.description}</p>
                        )}
                        <div className="flex items-center justify-between pt-1">
                          <span className="text-[10px] text-muted-foreground">{formatTime(record.publishedAt || record.createdAt)}</span>
                          <div className="flex items-center gap-1" onClick={e => e.stopPropagation()}>
                            {record.contentUrl && (
                              <Button variant="ghost" size="sm" className="h-6 w-6 p-0" onClick={() => window.open(record.contentUrl, '_blank')} title="查看原文">
                                <ExternalLinkIcon className="h-3 w-3" />
                              </Button>
                            )}
                            {record.contentId && !taskStatus && (
                              <Button variant="ghost" size="sm" className="h-6 w-6 p-0" onClick={() => handleStartAnalysis(record)} disabled={downloadingId === record.id} title="开始分析">
                                {downloadingId === record.id ? <Loader2Icon className="h-3 w-3 animate-spin" /> : <BotIcon className="h-3 w-3" />}
                              </Button>
                            )}
                            {record.contentId && taskStatus?.status === 'failed' && (
                              <Button variant="ghost" size="sm" className="h-6 w-6 p-0 text-red-500" onClick={() => handleStartAnalysis(record)} disabled={downloadingId === record.id} title="重新分析">
                                {downloadingId === record.id ? <Loader2Icon className="h-3 w-3 animate-spin" /> : <RotateCwIcon className="h-3 w-3" />}
                              </Button>
                            )}
                          </div>
                        </div>
                      </CardContent>
                    </Card>
                  )
                })}
              </div>
            </ScrollArea>

            {/* Pagination */}
            {totalPages > 1 && (
              <div className="flex items-center justify-center gap-2 py-3 border-t shrink-0">
                <Button variant="outline" size="sm" className="h-8 text-xs" disabled={page <= 0} onClick={() => loadRecords((page - 1) * PAGE_SIZE)}>
                  上一页
                </Button>
                <span className="text-xs text-muted-foreground px-2">{page + 1} / {totalPages}</span>
                <Button variant="outline" size="sm" className="h-8 text-xs" disabled={page >= totalPages - 1} onClick={() => loadRecords((page + 1) * PAGE_SIZE)}>
                  下一页
                </Button>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  )
}
