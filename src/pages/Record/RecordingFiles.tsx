import { ArrowLeftIcon, ExternalLinkIcon, FolderOpenIcon, Trash2Icon, SparklesIcon, VideoIcon, Loader2Icon, CheckCircle2Icon, XCircleIcon, ClockIcon, EyeIcon, RefreshCwIcon } from 'lucide-react'
import React, { useEffect, useMemo } from 'react'
import { useNavigate } from 'react-router'
import { Title } from '@/components/common/Title'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Progress } from '@/components/ui/progress'
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from '@/components/ui/tooltip'
import { useRecordingActions, useRecordingStore } from '@/hooks/useRecording'
import { useVideoTaskStore, useVideoTaskActions } from '@/hooks/useVideoTask'

function formatDuration(seconds: number): string {
  const h = Math.floor(seconds / 3600)
  const m = Math.floor((seconds % 3600) / 60)
  return `${h}时${m}分`
}

function formatFileSize(bytes: number): string {
  if (bytes < 1024) return `${bytes}B`
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)}KB`
  if (bytes < 1024 * 1024 * 1024) return `${(bytes / 1024 / 1024).toFixed(1)}MB`
  return `${(bytes / 1024 / 1024 / 1024).toFixed(2)}GB`
}

function getTaskForFile(file: RecordingFile, tasks: VideoTaskData[]): VideoTaskData | undefined {
  return tasks.find(t => t.fileId === file.id)
}

function TaskStatusBadge({ task }: { task: VideoTaskData }) {
  if (task.status === 'done') {
    return (
      <Badge variant="outline" className="text-green-500 border-green-500/50 bg-green-500/5">
        <CheckCircle2Icon className="h-3 w-3 mr-1" />
        分析完成
      </Badge>
    )
  }
  if (task.status === 'processing') {
    return (
      <Badge variant="outline" className="text-blue-500 border-blue-500/50 bg-blue-500/5">
        <Loader2Icon className="h-3 w-3 mr-1 animate-spin" />
        分析中 {task.progress}%
      </Badge>
    )
  }
  if (task.status === 'failed') {
    return (
      <TooltipProvider>
        <Tooltip>
          <TooltipTrigger>
            <Badge variant="outline" className="text-red-500 border-red-500/50 bg-red-500/5">
              <XCircleIcon className="h-3 w-3 mr-1" />
              分析失败
            </Badge>
          </TooltipTrigger>
          <TooltipContent>
            <p className="text-xs max-w-[200px]">{task.errorMessage || '未知错误'}</p>
          </TooltipContent>
        </Tooltip>
      </TooltipProvider>
    )
  }
  return (
    <Badge variant="outline" className="text-muted-foreground">
      <ClockIcon className="h-3 w-3 mr-1" />
      待分析
    </Badge>
  )
}

function TaskStatusDisplay({ task, file }: { task: VideoTaskData; file: RecordingFile }) {
  if (task.status === 'processing') {
    return (
      <div className="space-y-1.5">
        <div className="flex items-center gap-2">
          <Loader2Icon className="h-3.5 w-3.5 animate-spin text-blue-500" />
          <span className="text-xs text-muted-foreground">
            {task.mode === 'data_only' ? '数据复盘' : '视频分析'}进行中...
          </span>
        </div>
        <Progress value={task.progress} className="h-1.5" />
      </div>
    )
  }
  if (task.status === 'done') {
    return (
      <div className="flex items-center gap-2">
        <CheckCircle2Icon className="h-3.5 w-3.5 text-green-500" />
        <span className="text-xs text-muted-foreground">
          {task.mode === 'data_only' ? '数据复盘' : '视频分析'}已完成
        </span>
      </div>
    )
  }
  if (task.status === 'failed') {
    return (
      <div className="flex items-center gap-2">
        <XCircleIcon className="h-3.5 w-3.5 text-red-500" />
        <span className="text-xs text-red-500">{task.errorMessage || '分析失败'}</span>
      </div>
    )
  }
  return null
}

export default function RecordingFilesPage() {
  const navigate = useNavigate()
  const files = useRecordingStore(s => s.files)
  const tasks = useVideoTaskStore(s => s.tasks)
  const { loadFiles, openFolder, deleteFile, syncFiles } = useRecordingActions()
  const { loadTasks, createTask, deleteTask } = useVideoTaskActions()
  const [creatingMap, setCreatingMap] = React.useState<Record<string, boolean>>({})
  const [syncing, setSyncing] = React.useState(false)

  useEffect(() => {
    loadFiles()
    loadTasks()
  }, [])

  const handleSyncFromDisk = async () => {
    setSyncing(true)
    try {
      const result = await syncFiles()
      if (result.synced && result.imported > 0) {
        // files already reloaded in syncFiles
      }
    } catch (err) {
      console.error('同步文件失败:', err)
    }
    setSyncing(false)
  }

  const groupedByDate = useMemo(() => {
    return files.reduce<Record<string, RecordingFile[]>>((acc, file) => {
      const date = new Date(file.startTime).toLocaleDateString()
      if (!acc[date]) acc[date] = []
      acc[date].push(file)
      return acc
    }, {})
  }, [files])

  async function handleCreateTask(file: RecordingFile, mode: 'data_only' | 'video_full') {
    const key = `${file.id}_${mode}`
    setCreatingMap(prev => ({ ...prev, [key]: true }))
    try {
      await createTask({
        recordingId: file.id,
        fileId: file.id,
        mode,
      })
    } finally {
      setCreatingMap(prev => ({ ...prev, [key]: false }))
    }
  }

  async function handleDeleteTask(task: VideoTaskData) {
    await deleteTask(task.id)
  }

  return (
    <div className="container py-8 space-y-6">
      <div className="flex items-center gap-4">
        <Button variant="ghost" size="icon" onClick={() => navigate('/record')}>
          <ArrowLeftIcon className="h-5 w-5" />
        </Button>
        <Title title="视频分析" description="管理录制文件，启动 AI 视频分析" />
        <div className="flex items-center gap-2">
          <Button variant="outline" size="sm" onClick={handleSyncFromDisk} disabled={syncing}>
            <RefreshCwIcon className={`mr-1.5 h-4 w-4 ${syncing ? 'animate-spin' : ''}`} />
            {syncing ? '同步中...' : '从磁盘同步'}
          </Button>
          <Button variant="outline" size="sm" onClick={openFolder}>
            <FolderOpenIcon className="mr-1.5 h-4 w-4" />
            打开文件夹
          </Button>
        </div>
      </div>

      {files.length === 0 ? (
        <Card>
          <CardContent className="flex flex-col items-center justify-center py-12 text-center">
            <VideoIcon className="h-12 w-12 text-muted-foreground/50 mb-4" />
            <p className="text-muted-foreground mb-2">暂无录制文件</p>
            <p className="text-xs text-muted-foreground/60">开启直播监控并启用自动录制，录制的视频会出现在这里</p>
          </CardContent>
        </Card>
      ) : (
        Object.entries(groupedByDate).map(([date, dateFiles]) => (
          <div key={date} className="space-y-2">
            <h3 className="text-sm font-medium text-muted-foreground">{date}</h3>
            {dateFiles.map(file => {
              const task = getTaskForFile(file, tasks)
              const isCreatingData = creatingMap[`${file.id}_data_only`]
              const isCreatingVideo = creatingMap[`${file.id}_video_full`]

              return (
                <Card key={file.id} className={task?.status === 'done' ? 'border-green-500/20' : ''}>
                  <CardHeader className="py-3">
                    <div className="flex items-center justify-between">
                      <div className="flex items-center gap-2 min-w-0">
                        <CardTitle className="text-sm truncate">{file.fileName}</CardTitle>
                        <Badge variant="secondary" className="text-xs shrink-0">{file.format}</Badge>
                        {file.resolution && (
                          <Badge variant="outline" className="text-xs shrink-0">{file.resolution}</Badge>
                        )}
                        {task && <TaskStatusBadge task={task} />}
                      </div>
                      <div className="flex items-center gap-1 shrink-0">
                        {task?.status === 'done' && task.historyId && (
                          <Button
                            variant="ghost"
                            size="sm"
                            className="h-8 text-xs"
                            onClick={() => navigate(`/monitor/history/${task.historyId}/review`)}
                          >
                            <EyeIcon className="h-3.5 w-3.5 mr-1" />
                            查看复盘
                          </Button>
                        )}
                        <Button variant="ghost" size="icon" className="h-8 w-8" onClick={() => openFolder()}>
                          <ExternalLinkIcon className="h-3.5 w-3.5" />
                        </Button>
                        <Button variant="ghost" size="icon" className="h-8 w-8" onClick={() => deleteFile(file.id)}>
                          <Trash2Icon className="h-3.5 w-3.5" />
                        </Button>
                      </div>
                    </div>
                  </CardHeader>
                  <CardContent className="py-2 space-y-2">
                    <div className="text-xs text-muted-foreground flex gap-4">
                      <span>时长: {formatDuration(file.duration)}</span>
                      <span>大小: {formatFileSize(file.fileSize)}</span>
                      <span>录制: {new Date(file.startTime).toLocaleString()}</span>
                    </div>

                    {task ? (
                      <TaskStatusDisplay task={task} file={file} />
                    ) : (
                      <div className="flex items-center gap-2 pt-1">
                        <Button
                          variant="outline"
                          size="sm"
                          className="h-7 text-xs"
                          disabled={isCreatingData}
                          onClick={() => handleCreateTask(file, 'data_only')}
                        >
                          {isCreatingData ? (
                            <Loader2Icon className="h-3 w-3 mr-1 animate-spin" />
                          ) : (
                            <SparklesIcon className="h-3 w-3 mr-1" />
                          )}
                          仅数据复盘
                        </Button>
                        <Button
                          variant="default"
                          size="sm"
                          className="h-7 text-xs"
                          disabled={isCreatingVideo}
                          onClick={() => handleCreateTask(file, 'video_full')}
                        >
                          {isCreatingVideo ? (
                            <Loader2Icon className="h-3 w-3 mr-1 animate-spin" />
                          ) : (
                            <VideoIcon className="h-3 w-3 mr-1" />
                          )}
                          视频+数据复盘
                        </Button>
                      </div>
                    )}

                    {task && task.status === 'done' && task.mode === 'video_full' && !task.historyId && (
                      <div className="flex items-center gap-2 pt-1">
                        <Button
                          variant="outline"
                          size="sm"
                          className="h-7 text-xs"
                          onClick={() => handleCreateTask(file, 'data_only')}
                        >
                          <SparklesIcon className="h-3 w-3 mr-1" />
                          仅数据复盘
                        </Button>
                      </div>
                    )}
                  </CardContent>
                </Card>
              )
            })}
          </div>
        ))
      )}
    </div>
  )
}
