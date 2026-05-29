import { ArrowLeftIcon, DownloadIcon, ExternalLinkIcon, Loader2Icon, Trash2Icon } from 'lucide-react'
import { useEffect, useState } from 'react'
import { useParams, useNavigate } from 'react-router'
import { IPC_CHANNELS } from 'shared/ipcChannels'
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

  const totalPages = Math.ceil(total / PAGE_SIZE)

  useEffect(() => {
    loadRecords(0)
  }, [id])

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
                  <div className="flex items-center flex-shrink-0">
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
