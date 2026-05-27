import {
  ArrowLeftIcon,
  EyeIcon,
  HeartIcon,
  RefreshCwIcon,
  UsersIcon,
  ClockIcon,
  TvIcon,
  ChevronDownIcon,
  ChevronUpIcon,
  StarIcon,
  PlayIcon,
  SquareIcon,
  ListVideoIcon,
} from 'lucide-react'
import React, { useEffect, useState } from 'react'
import { useNavigate } from 'react-router'
import { Title } from '@/components/common/Title'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from '@/components/ui/collapsible'
import { useRecordingActions, useRecordingStore } from '@/hooks/useRecording'
import { useIpcListener } from '@/hooks/useIpc'
import { IPC_CHANNELS } from 'shared/ipcChannels'
import RealtimePanel from './RealtimePanel'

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
  if (n >= 100000000) return (n / 100000000).toFixed(2) + '亿'
  if (n >= 10000) return (n / 10000).toFixed(1) + '万'
  return n.toLocaleString()
}

function formatTime(ts: number | undefined | null): string {
  if (!ts) return '-'
  return new Date(ts).toLocaleTimeString()
}

function formatDuration(seconds: number): string {
  const h = Math.floor(seconds / 3600)
  const m = Math.floor((seconds % 3600) / 60)
  const s = seconds % 60
  if (h > 0) return `${h}时${m}分`
  return `${m}分${s}秒`
}

function getLiveDuration(startTime: number | undefined | null): string {
  if (!startTime) return '-'
  return formatDuration(Math.floor((Date.now() - startTime) / 1000))
}

function StatItem({ icon, label, value, color }: { icon: React.ReactNode; label: string; value: string; color?: string }) {
  return (
    <div className="flex items-center gap-2 text-sm">
      <span className={color || 'text-muted-foreground'}>{icon}</span>
      <span className="text-muted-foreground">{label}</span>
      <span className={`font-medium tabular-nums ${color || ''}`}>{value}</span>
    </div>
  )
}

function DataCard({ data, isLive, wsMessages, wsOnlineCount }: { data: LiveRoomData; isLive: boolean; wsMessages?: WSRealtimeMessage[]; wsOnlineCount?: number }) {
  const [showStreams, setShowStreams] = useState(false)
  const [showRealtime, setShowRealtime] = useState(false)
  const tasks = useRecordingStore(s => s.tasks)
  const { startRecording, stopRecording } = useRecordingActions()
  const recordingTask = tasks.find(t => t.targetId === data.targetId)
  const isRecording = recordingTask?.status === 'recording'

  const handleToggleRecording = async () => {
    if (isRecording) {
      await stopRecording(data.targetId)
    } else {
      const streamUrl = data.streamUrls?.[0]?.url
      if (streamUrl) {
        await startRecording(data.targetId, streamUrl)
      }
    }
  }

  const hasStreams = data.streamUrls && data.streamUrls.length > 0

  return (
    <Card className={isLive ? 'border-green-500/50' : 'opacity-60'}>
      <CardHeader className="pb-3">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-3">
            {data.userAvatarUrl ? (
              <img
                src={data.userAvatarUrl}
                alt=""
                className="w-9 h-9 rounded-full ring-2 ring-border"
                onError={e => { (e.target as HTMLImageElement).style.display = 'none' }}
              />
            ) : (
              <div className="w-9 h-9 rounded-full bg-muted ring-2 ring-border flex items-center justify-center">
                <UsersIcon className="h-4 w-4 text-muted-foreground" />
              </div>
            )}
            <div>
              <div className="flex items-center gap-2">
                <span className="font-semibold">{data.hostName}</span>
                {isLive && (
                  <Badge variant="outline" className="text-[10px] px-1.5 py-0 h-5 text-green-500 border-green-500/50">
                    <span className="w-1.5 h-1.5 rounded-full bg-green-500 mr-1 inline-block animate-pulse" />
                    LIVE
                  </Badge>
                )}
                {isRecording && (
                  <Badge variant="outline" className="text-[10px] px-1.5 py-0 h-5 text-red-500 border-red-500/50">
                    <span className="w-1.5 h-1.5 rounded-full bg-red-500 mr-1 inline-block animate-pulse" />
                    REC
                  </Badge>
                )}
              </div>
              <div className="flex items-center gap-2 mt-0.5">
                <Badge variant="outline" className={`text-[10px] px-1.5 py-0 h-4 ${platformColors[data.platform]}`}>
                  {platformLabels[data.platform]}
                </Badge>
                {data.shortId && <span className="text-[10px] text-muted-foreground">ID: {data.shortId}</span>}
              </div>
            </div>
          </div>
          <div className="flex items-center gap-1">
            {isLive && hasStreams && (
              <Button
                variant={isRecording ? 'default' : 'outline'}
                size="sm"
                className="h-8 px-2"
                onClick={handleToggleRecording}
              >
                {isRecording ? (
                  <SquareIcon className="h-3.5 w-3.5 text-red-500" />
                ) : (
                  <ListVideoIcon className="h-3.5 w-3.5" />
                )}
              </Button>
            )}
          </div>
        </div>
      </CardHeader>
      <CardContent className="space-y-4">
        {data.title && (
          <p className="text-sm text-muted-foreground line-clamp-2 leading-relaxed">{data.title}</p>
        )}

        <div className="grid grid-cols-2 gap-y-2.5 gap-x-4">
          <StatItem icon={<EyeIcon className="h-3.5 w-3.5" />} label="观看" value={formatNumber(data.viewerCount)} color="text-blue-500" />
          <StatItem icon={<HeartIcon className="h-3.5 w-3.5" />} label="点赞" value={formatNumber(data.likeCount)} color="text-red-500" />
          <StatItem icon={<UsersIcon className="h-3.5 w-3.5" />} label="粉丝" value={formatNumber(data.followerCount)} color="text-purple-500" />
          {isLive && (
            <>
              <StatItem icon={<ClockIcon className="h-3.5 w-3.5" />} label="开播" value={formatTime(data.startTime)} />
              <StatItem icon={<StarIcon className="h-3.5 w-3.5" />} label="已播" value={getLiveDuration(data.startTime)} />
            </>
          )}
        </div>

        {hasStreams && (
          <Collapsible open={showStreams} onOpenChange={setShowStreams}>
            <CollapsibleTrigger className="flex items-center gap-2 text-xs text-muted-foreground hover:text-foreground transition-colors w-full">
              <PlayIcon className="h-3.5 w-3.5" />
              <span>推流地址 ({data.streamUrls!.length})</span>
              {showStreams ? <ChevronUpIcon className="h-3 w-3 ml-auto" /> : <ChevronDownIcon className="h-3 w-3 ml-auto" />}
            </CollapsibleTrigger>
            <CollapsibleContent className="mt-2 space-y-1">
              {data.streamUrls!.map((s, i) => (
                <div key={i} className="flex items-center gap-2 text-xs text-muted-foreground">
                  <Badge variant="outline" className="text-[10px] px-1 py-0 h-4">{s.quality}</Badge>
                  <span className="truncate font-mono">{s.url}</span>
                  <Badge variant="secondary" className="text-[10px] px-1 py-0 h-4">{s.format}</Badge>
                </div>
              ))}
            </CollapsibleContent>
          </Collapsible>
        )}

        {isLive && (
          <RealtimePanel
            open={showRealtime}
            onOpenChange={setShowRealtime}
            messages={wsMessages || []}
            onlineCount={wsOnlineCount || 0}
          />
        )}
      </CardContent>
    </Card>
  )
}

export default function MonitorDataPage() {
  const navigate = useNavigate()
  const { loadTasks } = useRecordingActions()
  const [roomDataList, setRoomDataList] = useState<LiveRoomData[]>([])
  const [loading, setLoading] = useState(false)
  const [wsDataMap, setWsDataMap] = useState<Record<string, { messages: WSRealtimeMessage[]; onlineCount: number }>>({})

  useIpcListener(IPC_CHANNELS.tasks.monitor.wsEvent, (evt: unknown) => {
    const e = evt as WSRealtimeEvent
    if (!e?.targetId) return
    setWsDataMap(prev => {
      const existing = prev[e.targetId] || { messages: [], onlineCount: 0 }
      const newMessages = e.messages?.length ? e.messages : []
      const allMessages = [...existing.messages, ...newMessages].slice(-100)
      return {
        ...prev,
        [e.targetId]: {
          messages: allMessages,
          onlineCount: e.onlineCount || existing.onlineCount,
        },
      }
    })
  })

  const fetchData = async () => {
    setLoading(true)
    try {
      const data = await window.ipcRenderer.invoke(IPC_CHANNELS.tasks.monitor.getRoomData)
      setRoomDataList(data as LiveRoomData[])
    } catch {
    }
    setLoading(false)
  }

  useEffect(() => {
    fetchData()
    loadTasks()
    const interval = setInterval(fetchData, 10000)
    return () => clearInterval(interval)
  }, [])

  const liveData = roomDataList.filter(d => d.isLiving)
  const offlineData = roomDataList.filter(d => !d.isLiving)

  const totalViewers = roomDataList.reduce((sum, d) => sum + (d.viewerCount || 0), 0)
  const totalLikes = roomDataList.reduce((sum, d) => sum + (d.likeCount || 0), 0)

  return (
    <div className="container py-8 space-y-6">
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-4">
          <Button variant="ghost" size="icon" onClick={() => navigate('/monitor')}>
            <ArrowLeftIcon className="h-5 w-5" />
          </Button>
          <Title title="直播间数据" description="查看直播间的详细实时数据" />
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
            <CardTitle className="text-sm text-muted-foreground">总观看</CardTitle>
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold tabular-nums text-blue-500">{formatNumber(totalViewers)}</div>
          </CardContent>
        </Card>
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-sm text-muted-foreground">总点赞</CardTitle>
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold tabular-nums text-red-500">{formatNumber(totalLikes)}</div>
          </CardContent>
        </Card>
      </div>

      {roomDataList.length === 0 && !loading && (
        <Card>
          <CardContent className="flex flex-col items-center justify-center py-16 text-center">
            <TvIcon className="h-16 w-16 text-muted-foreground/30 mb-4" />
            <p className="text-muted-foreground mb-2">暂无直播间数据</p>
            <p className="text-xs text-muted-foreground/60">请在监控页面添加并启动监控后，数据将自动采集</p>
          </CardContent>
        </Card>
      )}

      {loading && roomDataList.length === 0 && (
        <Card>
          <CardContent className="flex items-center justify-center py-16">
            <RefreshCwIcon className="h-8 w-8 animate-spin text-muted-foreground" />
          </CardContent>
        </Card>
      )}

      {liveData.length > 0 && (
        <div className="space-y-3">
          <div className="flex items-center gap-2">
            <div className="w-2 h-2 rounded-full bg-green-500 animate-pulse" />
            <h3 className="text-sm font-medium text-muted-foreground">直播中 ({liveData.length})</h3>
          </div>
          <div className="grid grid-cols-1 xl:grid-cols-2 gap-4">
            {liveData.map(d => {
              const wsData = wsDataMap[d.roomId || '']
              return (
                <DataCard
                  key={d.targetId}
                  data={d}
                  isLive={true}
                  wsMessages={wsData?.messages}
                  wsOnlineCount={wsData?.onlineCount}
                />
              )
            })}
          </div>
        </div>
      )}

      {offlineData.length > 0 && (
        <div className="space-y-3">
          <h3 className="text-sm font-medium text-muted-foreground">已下播 / 未采集</h3>
          <div className="grid grid-cols-1 xl:grid-cols-2 gap-4">
            {offlineData.map(d => (
              <DataCard key={d.targetId} data={d} isLive={false} />
            ))}
          </div>
        </div>
      )}
    </div>
  )
}
