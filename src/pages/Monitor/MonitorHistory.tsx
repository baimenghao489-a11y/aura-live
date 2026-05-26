import { ArrowLeftIcon, ClockIcon, RefreshCwIcon } from 'lucide-react'
import React, { useEffect } from 'react'
import { useNavigate } from 'react-router'
import { Title } from '@/components/common/Title'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { useMonitorEvents, useMonitorStore } from '@/hooks/useMonitor'

const platformLabels: Record<MonitorPlatform, string> = {
  douyin: '抖音',
  kuaishou: '快手',
  wxchannel: '视频号',
  taobao: '淘宝',
  bilibili: 'B站',
  huya: '虎牙',
  douyu: '斗鱼',
  xiaohongshu: '小红书',
}

function formatDuration(ms?: number): string {
  if (!ms) return '未知'
  const seconds = Math.floor(ms / 1000)
  const h = Math.floor(seconds / 3600)
  const m = Math.floor((seconds % 3600) / 60)
  if (h > 0) return `${h}小时${m}分钟`
  return `${m}分钟`
}

export default function MonitorHistoryPage() {
  const navigate = useNavigate()
  const history = useMonitorStore(s => s.history)
  const { loadHistory } = useMonitorEvents()
  const [loading, setLoading] = React.useState(false)

  useEffect(() => {
    setLoading(true)
    loadHistory().finally(() => setLoading(false))
  }, [])

  return (
    <div className="container py-8 space-y-6">
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-4">
          <Button variant="ghost" size="icon" onClick={() => navigate('/monitor')}>
            <ArrowLeftIcon className="h-5 w-5" />
          </Button>
          <Title title="监控历史" description="查看主播的开播历史记录" />
        </div>
        <Button variant="outline" size="sm" onClick={() => { setLoading(true); loadHistory().finally(() => setLoading(false)) }} disabled={loading}>
          <RefreshCwIcon className={`mr-1.5 h-4 w-4 ${loading ? 'animate-spin' : ''}`} />
          刷新
        </Button>
      </div>

      {loading ? (
        <Card>
          <CardContent className="flex items-center justify-center py-12">
            <RefreshCwIcon className="h-8 w-8 animate-spin text-muted-foreground" />
          </CardContent>
        </Card>
      ) : history.length === 0 ? (
        <Card>
          <CardContent className="flex flex-col items-center justify-center py-12 text-center">
            <ClockIcon className="h-12 w-12 text-muted-foreground/50 mb-4" />
            <p className="text-muted-foreground">暂无监控历史记录</p>
          </CardContent>
        </Card>
      ) : (
        <div className="space-y-3">
          {history.map(record => (
            <Card key={record.id}>
              <CardHeader className="py-3">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <CardTitle className="text-sm">{record.hostName}</CardTitle>
                    <Badge variant="secondary" className="text-xs">
                      {platformLabels[record.platform]}
                    </Badge>
                    {record.recordingFile && (
                      <Badge variant="outline" className="text-xs text-green-600">已录制</Badge>
                    )}
                  </div>
                  <span className="text-xs text-muted-foreground">
                    {new Date(record.startTime).toLocaleDateString()}
                  </span>
                </div>
              </CardHeader>
              <CardContent className="py-2 text-sm text-muted-foreground">
                <div className="flex gap-4">
                  <span>开播: {new Date(record.startTime).toLocaleTimeString()}</span>
                  {record.endTime && (
                    <>
                      <span>下播: {new Date(record.endTime).toLocaleTimeString()}</span>
                      <span>时长: {formatDuration(record.duration)}</span>
                    </>
                  )}
                </div>
              </CardContent>
            </Card>
          ))}
        </div>
      )}
    </div>
  )
}
