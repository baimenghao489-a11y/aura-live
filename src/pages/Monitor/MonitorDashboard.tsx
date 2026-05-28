import { ArrowLeftIcon, RefreshCwIcon, EyeIcon, HeartIcon, UsersIcon, TvIcon, ClockIcon, StarIcon } from 'lucide-react'
import React, { useEffect, useState } from 'react'
import { useNavigate } from 'react-router'
import { Title } from '@/components/common/Title'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { useIpcListener } from '@/hooks/useIpc'
import { useMonitorStore } from '@/hooks/useMonitor'
import { IPC_CHANNELS } from 'shared/ipcChannels'

const platformLabels: Record<MonitorPlatform, string> = {
  douyin: '抖音', buyin: '巨量百应', kuaishou: '快手', wxchannel: '视频号', taobao: '淘宝',
  bilibili: 'B站', huya: '虎牙', douyu: '斗鱼', xiaohongshu: '小红书',
}

const platformColors: Record<MonitorPlatform, string> = {
  douyin: 'bg-pink-500/10 text-pink-500 border-pink-500/30',
  buyin: 'bg-blue-500/10 text-blue-500 border-blue-500/30',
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
  if (n >= 100000000) return (n / 100000000).toFixed(1) + '亿'
  if (n >= 10000) return (n / 10000).toFixed(1) + '万'
  return n.toLocaleString()
}

function formatTime(ts: number | undefined | null): string {
  if (!ts) return '-'
  return new Date(ts).toLocaleTimeString()
}

function getLiveDuration(startTime: number | undefined | null): string {
  if (!startTime) return '-'
  const seconds = Math.floor((Date.now() - startTime) / 1000)
  const h = Math.floor(seconds / 3600)
  const m = Math.floor((seconds % 3600) / 60)
  if (h > 0) return `${h}时${m}分`
  return `${m}分`
}

interface DashboardItem {
  hostName: string
  platform: MonitorPlatform
  title: string
  viewerCount: number
  likeCount: number
  followerCount: number
  startTime: number
  userAvatarUrl?: string
  onlineCount?: number
  targetId: string
}

function StatItem({ icon, label, value, color }: { icon: React.ReactNode; label: string; value: string; color?: string }) {
  return (
    <div className="flex items-center gap-1.5">
      <span className={color || 'text-muted-foreground'}>{icon}</span>
      <span className="text-xs text-muted-foreground">{label}</span>
      <span className={`text-sm font-bold tabular-nums ${color || ''}`}>{value}</span>
    </div>
  )
}

export default function MonitorDashboardPage() {
  const navigate = useNavigate()
  const statuses = useMonitorStore(s => s.statuses)
  const [roomDataList, setRoomDataList] = useState<LiveRoomData[]>([])
  const [loading, setLoading] = useState(false)
  const [wsDataMap, setWsDataMap] = useState<Record<string, { messages: WSRealtimeMessage[]; onlineCount: number }>>({})
  const now = Date.now()

  useIpcListener(IPC_CHANNELS.tasks.monitor.wsEvent, (evt: unknown) => {
    const e = evt as WSRealtimeEvent
    if (!e?.targetId) return
    setWsDataMap(prev => {
      const existing = prev[e.targetId] || { messages: [], onlineCount: 0 }
      return {
        ...prev,
        [e.targetId]: {
          messages: [...existing.messages, ...(e.messages || [])].slice(-50),
          onlineCount: e.onlineCount || existing.onlineCount,
        },
      }
    })
  })

  const fetchData = async () => {
    setLoading(true)
    try {
      const data: LiveRoomData[] = await window.ipcRenderer.invoke(IPC_CHANNELS.tasks.monitor.getRoomData)
      setRoomDataList(data)
    } catch {}
    setLoading(false)
  }

  useEffect(() => {
    fetchData()
    const interval = setInterval(fetchData, 10000)
    return () => clearInterval(interval)
  }, [])

  const liveItems: DashboardItem[] = roomDataList
    .filter(d => d.isLiving)
    .map(d => ({
      hostName: d.hostName,
      platform: d.platform,
      title: d.title || '',
      viewerCount: d.viewerCount || 0,
      likeCount: d.likeCount || 0,
      followerCount: d.followerCount || 0,
      startTime: d.startTime || 0,
      userAvatarUrl: d.userAvatarUrl,
      onlineCount: d.onlineCount || d.viewerCount || 0,
      targetId: d.targetId,
    }))

  const totalViewers = roomDataList.reduce((s, d) => s + (d.viewerCount || 0), 0)
  const totalLikes = roomDataList.reduce((s, d) => s + (d.likeCount || 0), 0)
  const totalLive = liveItems.length

  return (
    <div className="min-h-screen bg-background p-6 space-y-6">
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-4">
          <Button variant="ghost" size="icon" onClick={() => navigate('/monitor')}>
            <ArrowLeftIcon className="h-5 w-5" />
          </Button>
          <Title title="大屏展示" description="所有直播间概览" />
        </div>
        <Button variant="outline" size="sm" onClick={fetchData} disabled={loading}>
          <RefreshCwIcon className={`mr-1.5 h-4 w-4 ${loading ? 'animate-spin' : ''}`} />
          刷新
        </Button>
      </div>

      <div className="grid grid-cols-4 gap-4">
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-sm text-muted-foreground">直播中</CardTitle>
          </CardHeader>
          <CardContent>
            <div className="text-3xl font-bold text-green-500">{totalLive}</div>
          </CardContent>
        </Card>
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-sm text-muted-foreground">总观看</CardTitle>
          </CardHeader>
          <CardContent>
            <div className="text-3xl font-bold tabular-nums text-blue-500">{formatNumber(totalViewers)}</div>
          </CardContent>
        </Card>
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-sm text-muted-foreground">总点赞</CardTitle>
          </CardHeader>
          <CardContent>
            <div className="text-3xl font-bold tabular-nums text-red-500">{formatNumber(totalLikes)}</div>
          </CardContent>
        </Card>
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-sm text-muted-foreground">当前时间</CardTitle>
          </CardHeader>
          <CardContent>
            <div className="text-3xl font-bold tabular-nums">{new Date(now).toLocaleTimeString()}</div>
          </CardContent>
        </Card>
      </div>

      {liveItems.length === 0 && (
        <Card>
          <CardContent className="flex flex-col items-center justify-center py-20 text-center">
            <TvIcon className="h-20 w-20 text-muted-foreground/20 mb-4" />
            <p className="text-lg text-muted-foreground">暂无正在直播的房间</p>
          </CardContent>
        </Card>
      )}

      {liveItems.length > 0 && (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
          {liveItems.map(item => {
            const wsData = wsDataMap[item.targetId]
            const onlineCount = wsData?.onlineCount || item.onlineCount || 0
            const latestMsgs = wsData?.messages?.slice(-3) || []
            return (
              <Card
                key={item.targetId}
                className="border-green-500/40 hover:border-green-500/80 transition-colors cursor-pointer"
                onClick={() => navigate(`/monitor/data/${item.targetId}`)}
              >
                <CardContent className="pt-4">
                  <div className="flex items-center gap-3 mb-3">
                    {item.userAvatarUrl ? (
                      <img src={item.userAvatarUrl} alt="" className="w-10 h-10 rounded-full ring-2 ring-border"
                        onError={e => { (e.target as HTMLImageElement).style.display = 'none' }}
                      />
                    ) : (
                      <div className="w-10 h-10 rounded-full bg-muted ring-2 ring-border flex items-center justify-center">
                        <UsersIcon className="h-5 w-5 text-muted-foreground" />
                      </div>
                    )}
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-2">
                        <span className="font-semibold truncate">{item.hostName}</span>
                        <Badge variant="outline" className="text-[10px] px-1.5 py-0 h-5 text-green-500 border-green-500/50">
                          <span className="w-1.5 h-1.5 rounded-full bg-green-500 mr-1 inline-block animate-pulse" />
                          LIVE
                        </Badge>
                      </div>
                      <div className="flex items-center gap-2 text-xs text-muted-foreground">
                        <Badge variant="outline" className={`text-[10px] px-1 py-0 h-4 ${platformColors[item.platform]}`}>
                          {platformLabels[item.platform]}
                        </Badge>
                        <span>{formatTime(item.startTime)} 开播</span>
                        <span className="text-green-500">在线 {onlineCount}</span>
                      </div>
                    </div>
                  </div>

                  {item.title && (
                    <p className="text-sm text-muted-foreground line-clamp-1 mb-3">{item.title}</p>
                  )}

                  <div className="flex items-center gap-4 text-xs mb-3">
                    <span className="flex items-center gap-1 text-blue-500">
                      <EyeIcon className="h-3 w-3" /> {formatNumber(item.viewerCount)}
                    </span>
                    <span className="flex items-center gap-1 text-red-500">
                      <HeartIcon className="h-3 w-3" /> {formatNumber(item.likeCount)}
                    </span>
                    <span className="flex items-center gap-1 text-purple-500">
                      <UsersIcon className="h-3 w-3" /> {formatNumber(item.followerCount)}
                    </span>
                    <span className="flex items-center gap-1 text-amber-500">
                      <StarIcon className="h-3 w-3" /> {getLiveDuration(item.startTime)}
                    </span>
                  </div>

                  {latestMsgs.length > 0 && (
                    <div className="border-t pt-2 space-y-0.5">
                      {latestMsgs.map((msg, i) => {
                        const name = msg.user?.name || '匿名'
                        const typeLabel: Record<string, string> = {
                          chat: '💬', gift: '🎁', like: '👍', welcome: '🚪', follow: '➕',
                        }
                        return (
                          <div key={i} className="text-[10px] text-muted-foreground truncate">
                            {typeLabel[msg.type] || '•'} {name}: {msg.content || ''}
                          </div>
                        )
                      })}
                    </div>
                  )}
                </CardContent>
              </Card>
            )
          })}
        </div>
      )}
    </div>
  )
}
