import { FolderOpenIcon, SquareIcon, Trash2Icon } from 'lucide-react'
import React, { useEffect } from 'react'
import { useNavigate } from 'react-router'
import { Title } from '@/components/common/Title'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { useRecordingActions, useRecordingStore } from '@/hooks/useRecording'

const statusLabels: Record<RecordingStatus, { label: string; variant: 'default' | 'secondary' | 'destructive' }> = {
  recording: { label: '录制中', variant: 'default' },
  stopped: { label: '已停止', variant: 'secondary' },
  error: { label: '异常', variant: 'destructive' },
}

function formatDuration(seconds: number): string {
  const h = Math.floor(seconds / 3600)
  const m = Math.floor((seconds % 3600) / 60)
  const s = seconds % 60
  return `${h.toString().padStart(2, '0')}:${m.toString().padStart(2, '0')}:${s.toString().padStart(2, '0')}`
}

function formatFileSize(bytes: number): string {
  if (bytes < 1024) return `${bytes}B`
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)}KB`
  if (bytes < 1024 * 1024 * 1024) return `${(bytes / 1024 / 1024).toFixed(1)}MB`
  return `${(bytes / 1024 / 1024 / 1024).toFixed(2)}GB`
}

export default function RecordingTasksPage() {
  const navigate = useNavigate()
  const tasks = useRecordingStore(s => s.tasks)
  const { loadTasks, stopRecording } = useRecordingActions()

  useEffect(() => {
    loadTasks()
  }, [])

  const activeTasks = tasks.filter(t => t.status === 'recording')
  const stoppedTasks = tasks.filter(t => t.status !== 'recording')

  return (
    <div className="container py-8 space-y-6">
      <div className="flex items-center justify-between">
        <Title title="录制任务" description="管理正在进行的录制任务" />
        <div className="flex items-center gap-2">
          <Button variant="outline" size="sm" onClick={() => navigate('/record/files')}>
            <FolderOpenIcon className="mr-1.5 h-4 w-4" />
            录制文件
          </Button>
          <Button variant="outline" size="sm" onClick={() => navigate('/record/settings')}>
            录制设置
          </Button>
        </div>
      </div>

      {activeTasks.length > 0 && (
        <div className="space-y-3">
          <h3 className="text-sm font-medium text-muted-foreground">录制中 ({activeTasks.length})</h3>
          {activeTasks.map(task => (
            <Card key={task.id} className="border-blue-500/50">
              <CardHeader className="py-3">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <div className="w-2 h-2 rounded-full bg-blue-500 animate-pulse" />
                    <CardTitle className="text-sm">{task.hostName}</CardTitle>
                    <Badge variant={statusLabels[task.status].variant}>{statusLabels[task.status].label}</Badge>
                  </div>
                  <Button variant="ghost" size="sm" onClick={() => stopRecording(task.targetId)}>
                    <SquareIcon className="h-3.5 w-3.5" />
                  </Button>
                </div>
              </CardHeader>
              <CardContent className="py-2 text-xs text-muted-foreground">
                <div className="flex gap-4">
                  <span>时长: {formatDuration(task.duration)}</span>
                  <span>大小: {formatFileSize(task.fileSize)}</span>
                  <span className="truncate flex-1">{task.outputPath}</span>
                </div>
              </CardContent>
            </Card>
          ))}
        </div>
      )}

      <div className="space-y-3">
        <h3 className="text-sm font-medium text-muted-foreground">
          {activeTasks.length > 0 ? '历史录制' : '录制记录'}
        </h3>
        {stoppedTasks.length === 0 ? (
          <Card>
            <CardContent className="flex flex-col items-center justify-center py-12 text-center">
              <p className="text-muted-foreground">暂无录制记录</p>
            </CardContent>
          </Card>
        ) : (
          stoppedTasks.map(task => (
            <Card key={task.id}>
              <CardHeader className="py-3">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <CardTitle className="text-sm">{task.hostName}</CardTitle>
                    <Badge variant={statusLabels[task.status].variant}>{statusLabels[task.status].label}</Badge>
                  </div>
                </div>
              </CardHeader>
              <CardContent className="py-2 text-xs text-muted-foreground">
                <div className="flex gap-4">
                  <span>时长: {formatDuration(task.duration)}</span>
                  <span>大小: {formatFileSize(task.fileSize)}</span>
                  {task.error && <span className="text-red-500">错误: {task.error}</span>}
                </div>
              </CardContent>
            </Card>
          ))
        )}
      </div>
    </div>
  )
}
