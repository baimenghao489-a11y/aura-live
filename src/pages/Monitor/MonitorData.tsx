import { ArrowLeftIcon, EyeIcon, HeartIcon, RefreshCwIcon, UsersIcon, ClockIcon, TvIcon } from 'lucide-react'
import React, { useEffect, useState } from 'react'
import { useNavigate } from 'react-router'
import { Title } from '@/components/common/Title'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { useMonitorStore } from '@/hooks/useMonitor'
import { IPC_CHANNELS } from 'shared/ipcChannels'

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

const platformColors: Record<MonitorPlatform, string> = {
  douyin: 'bg-pink-500/10 text-pink-500 border-pink-500/30',
  kuaishou: 'bg-orange-500/10 text-orange-500 border-orange-500/30',
  wxchannel: 'bg-green-500/10 text-green-500 border-green-500/30',
  taobao: 'bg-red-500/10 text-red-500 border-red-500/30',
  bilibili: 'bg-blue-500/10 text-blue-500 border-blue-500/30',
  huya: 'bg-yellow-500/10 text-yellow-500 border-yellow-500/30',
  douyu: 'bg-purple-500/10 text-purple-500 border-purple-500/30',
  xiaohongshu: 'bg-red-500/10 text-red-500 border-red-500/30',
}

function formatNumber(n: number | undefined | null): string {
  if (n == null) return '-'
  if (n >= 10000) return (n / 10000).toFixed(1) + '万'
  return n.toLocaleString()
}

function formatTime(ts: number | undefined | null): string {
  if (!ts) return '-'
  return new Date(ts).toLocaleTimeString()
}

function DataCard({ data, isLive }: { data: LiveRoomData; isLive: boolean }) {
  return (
    <Card className={isLive ? 'border-green-500/50' : 'opacity-60'}>
      <CardHeader className="pb-3">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <div className={`w-2.5 h-2.5 rounded-full ${isLive ? 'bg-green-500 animate-pulse' : 'bg-gray-300'}`} />
            <CardTitle className="text-base">{data.hostName}</CardTitle>
            {isLive && (
              <Badge variant="outline" className="text-xs text-green-500 border-green-500/50">
                直播中
              </Badge>
            )}
          </div>
          <Badge variant="outline" className={platformColors[data.platform]}>
            {platformLabels[data.platform]}
          </Badge>
        </div>
      </CardHeader>
      <CardContent className="space-y-3">
        <div className="truncate text-sm text-muted-foreground">
          {data.title || data.roomName}
        </div>

        <div className="grid grid-cols-2 gap-3">
          <div className="flex items-center gap-2 text-sm">
            <EyeIcon className="h-4 w-4 text-muted-foreground" />
            <span className="text-muted-foreground">观看</span>
            <span className="font-medium tabular-nums">{formatNumber(data.viewerCount)}</span>
          </div>
          <div className="flex items-center gap-2 text-sm">
            <HeartIcon className="h-4 w-4 text-muted-foreground" />
            <span className="text-muted-foreground">点赞</span>
            <span className="font-medium tabular-nums">{formatNumber(data.likeCount)}</span>
          </div>
          <div className="flex items-center gap-2 text-sm">
            <ClockIcon className="h-4 w-4 text-muted-foreground" />
            <span className="text-muted-foreground">开播</span>
            <span className="font-medium tabular-nums">{formatTime(data.startTime)}</span>
          </div>
          <div className="flex items-center gap-2 text-sm">
            <UsersIcon className="h-4 w-4 text-muted-foreground" />
            <span className="text-muted-foreground">采集</span>
            <span className="font-medium tabular-nums">{formatTime(data.timestamp)}</span>
          </div>
        </div>
      </CardContent>
    </Card>
  )
}

export default function MonitorDataPage() {
  const navigate = useNavigate()
  const monitoringIds = useMonitorStore(s => s.monitoringIds)
  const [roomDataList, setRoomDataList] = useState<LiveRoomData[]>([])
  const [loading, setLoading] = useState(false)

  const fetchData = async () => {
    setLoading(true)
    try {
      const data = await window.ipcRenderer.invoke(IPC_CHANNELS.tasks.monitor.getRoomData)
      setRoomDataList(data as LiveRoomData[])
    } catch {
      // ignore
    }
    setLoading(false)
  }

  useEffect(() => {
    fetchData()
    const interval = setInterval(fetchData, 15000)
    return () => clearInterval(interval)
  }, [])

  const liveData = roomDataList.filter(d =>
    monitoringIds.includes(d.targetId)
  )
  const offlineData = roomDataList.filter(d =>
    !monitoringIds.includes(d.targetId)
  )

  return (
    <div className="container py-8 space-y-6">
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-4">
          <Button variant="ghost" size="icon" onClick={() => navigate('/monitor')}>
            <ArrowLeftIcon className="h-5 w-5" />
          </Button>
          <Title title="直播间数据" description="查看直播间的实时数据" />
        </div>
        <Button variant="outline" size="sm" onClick={fetchData} disabled={loading}>
          <RefreshCwIcon className={`mr-1.5 h-4 w-4 ${loading ? 'animate-spin' : ''}`} />
          刷新
        </Button>
      </div>

      <div className="grid grid-cols-3 gap-4">
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-sm text-muted-foreground">直播中</CardTitle>
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold text-green-500">{liveData.length}</div>
          </CardContent>
        </Card>
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-sm text-muted-foreground">总采集目标</CardTitle>
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold">{roomDataList.length}</div>
          </CardContent>
        </Card>
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-sm text-muted-foreground">总观看</CardTitle>
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold tabular-nums">
              {formatNumber(roomDataList.reduce((sum, d) => sum + (d.viewerCount || 0), 0))}
            </div>
          </CardContent>
        </Card>
      </div>

      {roomDataList.length === 0 && !loading && (
        <Card>
          <CardContent className="flex flex-col items-center justify-center py-12 text-center">
            <TvIcon className="h-12 w-12 text-muted-foreground/50 mb-4" />
            <p className="text-muted-foreground mb-2">暂无直播间数据</p>
            <p className="text-xs text-muted-foreground/60">请在监控页面添加并启动监控后，数据将自动采集</p>
          </CardContent>
        </Card>
      )}

      {loading && roomDataList.length === 0 && (
        <Card>
          <CardContent className="flex items-center justify-center py-12">
            <RefreshCwIcon className="h-8 w-8 animate-spin text-muted-foreground" />
          </CardContent>
        </Card>
      )}

      {liveData.length > 0 && (
        <div className="space-y-3">
          <h3 className="text-sm font-medium text-muted-foreground">直播中</h3>
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {liveData.map(d => (
              <DataCard key={d.targetId} data={d} isLive={true} />
            ))}
          </div>
        </div>
      )}

      {offlineData.length > 0 && (
        <div className="space-y-3">
          <h3 className="text-sm font-medium text-muted-foreground">已下播 / 未采集</h3>
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {offlineData.map(d => (
              <DataCard key={d.targetId} data={d} isLive={false} />
            ))}
          </div>
        </div>
      )}
    </div>
  )
}
