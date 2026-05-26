import { ArrowLeftIcon, ExternalLinkIcon, FolderOpenIcon, Trash2Icon } from 'lucide-react'
import React, { useEffect } from 'react'
import { useNavigate } from 'react-router'
import { Title } from '@/components/common/Title'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { useRecordingActions, useRecordingStore } from '@/hooks/useRecording'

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

export default function RecordingFilesPage() {
  const navigate = useNavigate()
  const files = useRecordingStore(s => s.files)
  const { loadFiles, openFolder, deleteFile } = useRecordingActions()

  useEffect(() => {
    loadFiles()
  }, [])

  const groupedByDate = files.reduce<Record<string, RecordingFile[]>>((acc, file) => {
    const date = new Date(file.startTime).toLocaleDateString()
    if (!acc[date]) acc[date] = []
    acc[date].push(file)
    return acc
  }, {})

  return (
    <div className="container py-8 space-y-6">
      <div className="flex items-center gap-4">
        <Button variant="ghost" size="icon" onClick={() => navigate('/record')}>
          <ArrowLeftIcon className="h-5 w-5" />
        </Button>
        <Title title="录制文件" description="浏览已完成的录制文件" />
        <Button variant="outline" size="sm" onClick={openFolder} className="ml-auto">
          <FolderOpenIcon className="mr-1.5 h-4 w-4" />
          打开文件夹
        </Button>
      </div>

      {files.length === 0 ? (
        <Card>
          <CardContent className="flex flex-col items-center justify-center py-12 text-center">
            <p className="text-muted-foreground">暂无录制文件</p>
          </CardContent>
        </Card>
      ) : (
        Object.entries(groupedByDate).map(([date, dateFiles]) => (
          <div key={date} className="space-y-2">
            <h3 className="text-sm font-medium text-muted-foreground">{date}</h3>
            {dateFiles.map(file => (
              <Card key={file.id}>
                <CardHeader className="py-3">
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-2 min-w-0">
                      <CardTitle className="text-sm truncate">{file.fileName}</CardTitle>
                      <Badge variant="secondary" className="text-xs shrink-0">{file.format}</Badge>
                      {file.resolution && (
                        <Badge variant="outline" className="text-xs shrink-0">{file.resolution}</Badge>
                      )}
                    </div>
                    <div className="flex items-center gap-1 shrink-0">
                      <Button variant="ghost" size="icon" className="h-8 w-8" onClick={() => openFolder()}>
                        <ExternalLinkIcon className="h-3.5 w-3.5" />
                      </Button>
                      <Button variant="ghost" size="icon" className="h-8 w-8" onClick={() => deleteFile(file.id)}>
                        <Trash2Icon className="h-3.5 w-3.5" />
                      </Button>
                    </div>
                  </div>
                </CardHeader>
                <CardContent className="py-2 text-xs text-muted-foreground">
                  <div className="flex gap-4">
                    <span>时长: {formatDuration(file.duration)}</span>
                    <span>大小: {formatFileSize(file.fileSize)}</span>
                    <span>录制: {new Date(file.startTime).toLocaleString()}</span>
                  </div>
                </CardContent>
              </Card>
            ))}
          </div>
        ))
      )}
    </div>
  )
}
