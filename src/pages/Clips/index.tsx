import { FlameIcon, FilmIcon, FolderOpenIcon, PencilIcon, RefreshCwIcon, SparklesIcon, Trash2Icon, Loader2Icon, ImageIcon } from 'lucide-react'
import { useEffect, useState } from 'react'
import { IPC_CHANNELS } from 'shared/ipcChannels'
import { Title } from '@/components/common/Title'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent } from '@/components/ui/card'
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Textarea } from '@/components/ui/textarea'
import { useToast } from '@/hooks/useToast'

const highlightTypeLabels: Record<string, { label: string; className: string }> = {
  barrage_highlight: { label: '弹幕爆发', className: 'bg-orange-500/10 text-orange-600 border-orange-500/30' },
  comment_burst: { label: '互动爆发', className: 'bg-purple-500/10 text-purple-600 border-purple-500/30' },
  peak_viewers: { label: '人气高峰', className: 'bg-blue-500/10 text-blue-600 border-blue-500/30' },
  order_peak: { label: '转化高峰', className: 'bg-green-500/10 text-green-600 border-green-500/30' },
  gift_peak: { label: '礼物高峰', className: 'bg-pink-500/10 text-pink-600 border-pink-500/30' },
}

function formatDuration(ms: number): string {
  const s = Math.floor(ms / 1000)
  const m = Math.floor(s / 60)
  const sec = s % 60
  return `${m}:${String(sec).padStart(2, '0')}`
}

interface ClipData {
  id: string
  recordingFileId: string
  historyId: string | null
  startMs: number
  endMs: number
  durationMs: number
  videoPath: string
  coverPath: string | null
  heatScore: number
  highlightType: string | null
  aiTitle: string | null
  aiDescription: string | null
  aiTags: string | null
  status: string
  createdAt: number
}

function ClipCard({ clip, onRefresh }: { clip: ClipData; onRefresh: () => void }) {
  const { toast } = useToast()
  const [editing, setEditing] = useState(false)
  const [title, setTitle] = useState(clip.aiTitle || '')
  const [desc, setDesc] = useState(clip.aiDescription || '')
  const [regenerating, setRegenerating] = useState(false)
  const tags: string[] = clip.aiTags ? JSON.parse(clip.aiTags) : []
  const typeConfig = highlightTypeLabels[clip.highlightType || ''] || { label: clip.highlightType || '未知', className: 'bg-gray-500/10 text-gray-600 border-gray-500/30' }

  async function handleSave() {
    await window.ipcRenderer.invoke(IPC_CHANNELS.tasks.clip.updateClip, clip.id, { aiTitle: title, aiDescription: desc })
    setEditing(false)
    onRefresh()
    toast.success('已保存')
  }

  async function handleRegenerate() {
    setRegenerating(true)
    try {
      const result = await window.ipcRenderer.invoke(IPC_CHANNELS.tasks.clip.regenerateTitle, clip.id)
      if (result?.success) {
        toast.success('标题已重新生成')
        onRefresh()
      } else {
        toast.error(result?.error || '生成失败')
      }
    } catch (e: any) {
      toast.error(e.message || '生成失败')
    }
    setRegenerating(false)
  }

  async function handleDelete() {
    await window.ipcRenderer.invoke(IPC_CHANNELS.tasks.clip.deleteClip, clip.id)
    toast.success('已删除')
    onRefresh()
  }

  async function handleOpenFolder() {
    if (clip.videoPath) {
      await window.ipcRenderer.invoke(IPC_CHANNELS.app.openExternal, clip.videoPath)
    }
  }

  return (
    <Card className="overflow-hidden">
      {/* 封面区域 */}
      <div className="relative h-32 bg-muted/30 flex items-center justify-center">
        {clip.coverPath ? (
          <img src={`file://${clip.coverPath}`} alt={clip.aiTitle || '切片'} className="w-full h-full object-cover" />
        ) : (
          <FilmIcon className="h-10 w-10 text-muted-foreground/30" />
        )}
        <div className="absolute top-2 left-2 flex gap-1.5">
          <Badge className={typeConfig.className}>{typeConfig.label}</Badge>
          {clip.heatScore > 0 && (
            <Badge className={`text-xs ${clip.heatScore >= 90 ? 'bg-red-500/10 text-red-600 border-red-500/30' : clip.heatScore >= 75 ? 'bg-orange-500/10 text-orange-600 border-orange-500/30' : 'bg-yellow-500/10 text-yellow-600 border-yellow-500/30'}`}>
              <FlameIcon className="h-3 w-3 mr-0.5" />
              {clip.heatScore}
            </Badge>
          )}
        </div>
        <div className="absolute bottom-2 right-2">
          <Badge variant="secondary" className="text-xs font-mono">{formatDuration(clip.durationMs)}</Badge>
        </div>
      </div>

      <CardContent className="p-3 space-y-2">
        {/* 标题 */}
        <div className="flex items-start justify-between gap-2">
          <p className="text-sm font-medium line-clamp-2 flex-1">{clip.aiTitle || '未命名切片'}</p>
          <div className="flex gap-1 shrink-0">
            <Button variant="ghost" size="icon" className="h-7 w-7" onClick={handleRegenerate} disabled={regenerating}>
              {regenerating ? <Loader2Icon className="h-3.5 w-3.5 animate-spin" /> : <SparklesIcon className="h-3.5 w-3.5" />}
            </Button>
            <Dialog open={editing} onOpenChange={setEditing}>
              <DialogTrigger asChild>
                <Button variant="ghost" size="icon" className="h-7 w-7" onClick={() => setEditing(true)}>
                  <PencilIcon className="h-3.5 w-3.5" />
                </Button>
              </DialogTrigger>
              <DialogContent>
                <DialogHeader>
                  <DialogTitle>编辑切片</DialogTitle>
                </DialogHeader>
                <div className="space-y-4">
                  <div>
                    <Label>标题</Label>
                    <Input value={title} onChange={e => setTitle(e.target.value)} />
                  </div>
                  <div>
                    <Label>简介</Label>
                    <Textarea value={desc} onChange={e => setDesc(e.target.value)} rows={3} />
                  </div>
                  <div className="flex justify-end gap-2">
                    <Button variant="outline" onClick={() => setEditing(false)}>取消</Button>
                    <Button onClick={handleSave}>保存</Button>
                  </div>
                </div>
              </DialogContent>
            </Dialog>
          </div>
        </div>

        {/* 简介 */}
        {clip.aiDescription && (
          <p className="text-xs text-muted-foreground line-clamp-2">{clip.aiDescription}</p>
        )}

        {/* 标签 */}
        {tags.length > 0 && (
          <div className="flex flex-wrap gap-1">
            {tags.map((tag, i) => (
              <span key={i} className="text-[10px] bg-muted/50 rounded px-1.5 py-0.5">{tag}</span>
            ))}
          </div>
        )}

        {/* 操作 */}
        <div className="flex gap-2 pt-1">
          <Button variant="outline" size="sm" className="h-7 text-xs flex-1" onClick={handleOpenFolder}>
            <FolderOpenIcon className="h-3 w-3 mr-1" />
            打开
          </Button>
          <Button variant="ghost" size="sm" className="h-7 text-xs text-destructive" onClick={handleDelete}>
            <Trash2Icon className="h-3 w-3" />
          </Button>
        </div>
      </CardContent>
    </Card>
  )
}

export default function ClipLibrary() {
  const [clips, setClips] = useState<ClipData[]>([])
  const [loading, setLoading] = useState(true)
  const { toast } = useToast()

  async function loadClips() {
    setLoading(true)
    try {
      const data = await window.ipcRenderer.invoke(IPC_CHANNELS.tasks.clip.getClips)
      setClips(data || [])
    } catch {}
    setLoading(false)
  }

  useEffect(() => {
    loadClips()
  }, [])

  async function handleBatchGenerate() {
    try {
      // 获取录制文件列表，让用户选择（简化：用最近文件）
      const files: any[] = await window.ipcRenderer.invoke(IPC_CHANNELS.tasks.recording.getFiles)
      if (!files || files.length === 0) {
        toast.error('没有可用的录制文件')
        return
      }
      const file = files[0] // 简化：取最近的
      const result = await window.ipcRenderer.invoke(IPC_CHANNELS.tasks.clip.batchGenerate, {
        recordingFileId: file.id,
      })
      if (result?.success) {
        toast.success(`已生成 ${result.clips?.length || 0} 个切片`)
        loadClips()
      } else {
        toast.error(result?.error || '生成失败')
      }
    } catch (e: any) {
      toast.error(e.message || '生成失败')
    }
  }

  return (
    <div className="container py-8 space-y-6">
      <div className="flex items-center justify-between">
        <Title title="切片库" description="AI 自动识别高光时刻，生成短视频切片" />
        <Button size="sm" onClick={handleBatchGenerate}>
          <SparklesIcon className="mr-2 h-4 w-4" />
          批量生成
        </Button>
      </div>

      {loading ? (
        <div className="flex items-center justify-center py-12">
          <Loader2Icon className="h-6 w-6 animate-spin text-muted-foreground" />
        </div>
      ) : clips.length === 0 ? (
        <Card className="border-dashed">
          <CardContent className="py-12 text-center">
            <FilmIcon className="mx-auto h-10 w-10 text-muted-foreground/50 mb-4" />
            <p className="text-muted-foreground mb-4">暂无切片，点击「批量生成」从录制文件中自动识别高光并切片</p>
          </CardContent>
        </Card>
      ) : (
        <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5 gap-4">
          {clips.map(clip => (
            <ClipCard key={clip.id} clip={clip} onRefresh={loadClips} />
          ))}
        </div>
      )}
    </div>
  )
}
