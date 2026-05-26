import { HistoryIcon, ListVideoIcon, PlusIcon, PlayIcon, SquareIcon, Trash2Icon, Loader2Icon, PencilIcon, BarChart3Icon } from 'lucide-react'
import React, { useEffect } from 'react'
import { useNavigate } from 'react-router'
import { Title } from '@/components/common/Title'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { useToast } from '@/hooks/useToast'
import { useMonitorActions, useMonitorEvents, useMonitorStore, useSyncTargets } from '@/hooks/useMonitor'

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

const LiveMonitorCard = React.memo(({ target }: { target: LiveMonitorTarget }) => {
  const status = useMonitorStore(s => s.statuses[target.id])
  const isMonitoring = useMonitorStore(s => s.monitoringIds.includes(target.id))
  const navigate = useNavigate()
  const { handleStartMonitor, handleStopMonitor, handleRemoveTarget } = useMonitorActions()
  const { toast } = useToast()
  const [loading, setLoading] = React.useState(false)

  const isLiving = status?.type === 'live_start' && status.data?.isLiving
  const isError = status?.type === 'error'

  const onToggleMonitor = async () => {
    if (isMonitoring) {
      await handleStopMonitor(target.id)
    } else {
      setLoading(true)
      const result = await handleStartMonitor(target.id)
      setLoading(false)
      if (result && !result.ok && result.error) {
        toast.error(result.error)
      }
    }
  }

  return (
    <Card className={isLiving ? 'border-green-500/50' : ''}>
      <CardHeader className="pb-3">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <div className={`w-2.5 h-2.5 rounded-full ${isLiving ? 'bg-green-500 animate-pulse' : 'bg-gray-300'}`} />
            <CardTitle className="text-base">{target.alias || target.hostName}</CardTitle>
            {isMonitoring && (
              <Badge variant="outline" className="text-xs text-blue-500 border-blue-500/50">
                监控中
              </Badge>
            )}
          </div>
          <Badge variant={isLiving ? 'default' : 'secondary'}>
            {platformLabels[target.platform]}
          </Badge>
        </div>
        <CardDescription className="text-xs truncate">{target.url}</CardDescription>
      </CardHeader>
      <CardContent>
        {isLiving && status?.data && (
          <div className="space-y-1 mb-3 text-sm text-muted-foreground">
            <div className="truncate">标题: {status.data.title || status.data.roomName}</div>
            {status.data.viewerCount !== undefined && (
              <div>观看: {status.data.viewerCount.toLocaleString()}</div>
            )}
            {status.data.startTime && (
              <div>开播: {new Date(status.data.startTime).toLocaleTimeString()}</div>
            )}
          </div>
        )}
        {isError && (
          <div className="mb-3 text-sm text-red-500">
            {status?.error || '检测出错'}
          </div>
        )}
        <div className="flex items-center gap-2">
          <Button
            variant="outline"
            size="sm"
            onClick={onToggleMonitor}
            disabled={loading}
          >
            {loading ? (
              <Loader2Icon className="mr-1 h-3.5 w-3.5 animate-spin" />
            ) : isMonitoring ? (
              <SquareIcon className="mr-1 h-3.5 w-3.5" />
            ) : (
              <PlayIcon className="mr-1 h-3.5 w-3.5" />
            )}
            {isMonitoring ? '停止监控' : '开始监控'}
          </Button>
          <Button variant="ghost" size="sm" onClick={() => navigate(`/monitor/edit/${target.id}`)}>
            <PencilIcon className="h-3.5 w-3.5" />
          </Button>
          <Button variant="ghost" size="sm" onClick={() => handleRemoveTarget(target.id)}>
            <Trash2Icon className="h-3.5 w-3.5" />
          </Button>
        </div>
      </CardContent>
    </Card>
  )
})

export default function MonitorPage() {
  const targets = useMonitorStore(s => s.targets)
  const synced = useMonitorStore(s => s.synced)
  const navigate = useNavigate()
  const { loadHistory } = useMonitorEvents()
  const { doSync } = useSyncTargets()

  useEffect(() => {
    loadHistory()
    doSync()
  }, [])

  const liveCount = useMonitorStore(s =>
    Object.values(s.statuses).filter(st => st?.type === 'live_start' && st.data?.isLiving).length,
  )
  const monitoringCount = useMonitorStore(s => s.monitoringIds.length)

  return (
    <div className="container py-8 space-y-6">
      <div className="flex items-center justify-between">
        <Title title="开播监控" description="监控主播的直播状态" />
        <div className="flex items-center gap-2">
          <Button variant="outline" size="sm" onClick={() => navigate('/monitor/data')}>
            <BarChart3Icon className="mr-1.5 h-4 w-4" />
            直播间数据
          </Button>
          <Button variant="outline" size="sm" onClick={() => navigate('/monitor/history')}>
            <HistoryIcon className="mr-1.5 h-4 w-4" />
            监控历史
          </Button>
          <Button size="sm" onClick={() => navigate('/monitor/add')}>
            <PlusIcon className="mr-1.5 h-4 w-4" />
            添加监控
          </Button>
        </div>
      </div>

      <div className="grid grid-cols-3 gap-4">
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-sm text-muted-foreground">监控总数</CardTitle>
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold">{targets.length}</div>
          </CardContent>
        </Card>
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-sm text-muted-foreground">正在直播</CardTitle>
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold text-green-500">{liveCount}</div>
          </CardContent>
        </Card>
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-sm text-muted-foreground">监控运行中</CardTitle>
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold text-blue-500">{monitoringCount}</div>
          </CardContent>
        </Card>
      </div>

      {!synced && targets.length > 0 ? (
        <Card>
          <CardContent className="flex flex-col items-center justify-center py-12 text-center">
            <Loader2Icon className="h-8 w-8 animate-spin text-muted-foreground mb-2" />
            <p className="text-muted-foreground">正在同步监控目标...</p>
          </CardContent>
        </Card>
      ) : targets.length === 0 ? (
        <Card>
          <CardContent className="flex flex-col items-center justify-center py-12 text-center">
            <ListVideoIcon className="h-12 w-12 text-muted-foreground/50 mb-4" />
            <p className="text-muted-foreground mb-4">还没有添加任何监控目标</p>
            <Button onClick={() => navigate('/monitor/add')}>
              <PlusIcon className="mr-1.5 h-4 w-4" />
              添加第一个监控
            </Button>
          </CardContent>
        </Card>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {targets.map(target => (
            <LiveMonitorCard key={target.id} target={target} />
          ))}
        </div>
      )}
    </div>
  )
}
