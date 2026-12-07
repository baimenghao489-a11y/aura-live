import {
  ArrowLeftIcon,
  RefreshCwIcon,
  UsersIcon,
  TvIcon,
  MonitorIcon,
  ExternalLinkIcon,
} from 'lucide-react'
import React, { useEffect, useState } from 'react'
import { useNavigate } from 'react-router'
import { Title } from '@/components/common/Title'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent } from '@/components/ui/card'
import { IPC_CHANNELS } from 'shared/ipcChannels'

const platformLabels: Record<MonitorPlatform, string> = {
  douyin: '抖音', buyin: '巨量百应', kuaishou: '快手', wxchannel: '视频号', taobao: '淘宝',
  bilibili: 'B站', huya: '虎牙', douyu: '斗鱼', xiaohongshu: '小红书',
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

export default function MonitorDataPage() {
  const navigate = useNavigate()
  const [roomDataList, setRoomDataList] = useState<LiveRoomData[]>([])
  const [loading, setLoading] = useState(false)

  const fetchData = async () => {
    setLoading(true)
    try {
      const data = await window.ipcRenderer.invoke(IPC_CHANNELS.tasks.monitor.getRoomData)
      setRoomDataList(data as LiveRoomData[])
    } catch {}
    setLoading(false)
  }

  useEffect(() => {
    fetchData()
    const interval = setInterval(fetchData, 10000)
    return () => clearInterval(interval)
  }, [])

  const liveData = roomDataList.filter(d => d.isLiving)
  const offlineData = roomDataList.filter(d => !d.isLiving)
  const allData = [...liveData, ...offlineData]

  return (
    <div className="container py-8 space-y-6">
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-4">
          <Button variant="ghost" size="icon" onClick={() => navigate('/monitor')}>
            <ArrowLeftIcon className="h-5 w-5" />
          </Button>
          <Title title="直播间数据" description={`共 ${roomDataList.length} 个直播间`} />
        </div>
        <div className="flex items-center gap-2">
          <Button variant="outline" size="sm" onClick={() => navigate('/monitor/dashboard')}>
            <MonitorIcon className="mr-1.5 h-4 w-4" />
            大屏展示
          </Button>
          <Button variant="outline" size="sm" onClick={fetchData} disabled={loading}>
            <RefreshCwIcon className={`mr-1.5 h-4 w-4 ${loading ? 'animate-spin' : ''}`} />
            刷新
          </Button>
        </div>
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

      {allData.length > 0 && (
        <div className="rounded-lg border bg-card overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full">
              <thead>
                <tr className="border-b text-xs text-muted-foreground bg-muted/30">
                  <th className="text-left py-3 px-4 font-medium">状态</th>
                  <th className="text-left py-3 px-4 font-medium">主播</th>
                  <th className="text-left py-3 px-4 font-medium">平台</th>
                  <th className="text-left py-3 px-4 font-medium w-[30%]">标题</th>
                  <th className="text-center py-3 px-4 font-medium">观看</th>
                  <th className="text-center py-3 px-4 font-medium">点赞</th>
                  <th className="text-center py-3 px-4 font-medium">粉丝</th>
                  <th className="text-center py-3 px-4 font-medium">开播/已播</th>
                </tr>
              </thead>
              <tbody>
                {allData.map(d => {
                  const isLive = d.isLiving
                  return (
                    <tr
                      key={d.targetId}
                      className={`border-b last:border-0 hover:bg-muted/50 transition-colors cursor-pointer ${isLive ? 'bg-green-500/5' : ''}`}
                      onClick={() => navigate(`/monitor/data/${d.targetId}`)}
                    >
                      <td className="py-2.5 px-4">
                        {isLive ? (
                          <Badge variant="outline" className="text-[10px] px-1.5 py-0 h-5 text-green-500 border-green-500/50">
                            <span className="w-1.5 h-1.5 rounded-full bg-green-500 mr-1 inline-block animate-pulse" />
                            LIVE
                          </Badge>
                        ) : (
                          <Badge variant="outline" className="text-[10px] px-1.5 py-0 h-5 text-muted-foreground">
                            离线
                          </Badge>
                        )}
                      </td>
                      <td className="py-2.5 px-4">
                        <div className="flex items-center gap-2">
                          {d.userAvatarUrl ? (
                            <img src={d.userAvatarUrl} alt="" className="w-6 h-6 rounded-full"
                              onError={e => { (e.target as HTMLImageElement).style.display = 'none' }}
                            />
                          ) : (
                            <div className="w-6 h-6 rounded-full bg-muted flex items-center justify-center">
                              <UsersIcon className="h-3 w-3 text-muted-foreground" />
                            </div>
                          )}
                          <span className="font-medium text-sm">{d.hostName}</span>
                          <ExternalLinkIcon className="h-3 w-3 text-muted-foreground opacity-0 group-hover:opacity-100" />
                        </div>
                      </td>
                      <td className="py-2.5 px-4">
                        <Badge variant="secondary" className="text-[10px] px-1.5 py-0 h-5">
                          {platformLabels[d.platform]}
                        </Badge>
                      </td>
                      <td className="py-2.5 px-4">
                        <span className="text-xs text-muted-foreground line-clamp-1">
                          {d.title || d.roomName || '-'}
                        </span>
                      </td>
                      <td className="py-2.5 px-4 text-center">
                        <span className="text-xs font-medium tabular-nums text-blue-500">{formatNumber(d.viewerCount)}</span>
                      </td>
                      <td className="py-2.5 px-4 text-center">
                        <span className="text-xs font-medium tabular-nums text-red-500">{formatNumber(d.likeCount)}</span>
                      </td>
                      <td className="py-2.5 px-4 text-center">
                        <span className="text-xs font-medium tabular-nums text-purple-500">{formatNumber(d.followerCount)}</span>
                      </td>
                      <td className="py-2.5 px-4 text-center">
                        {isLive ? (
                          <div className="flex flex-col items-center gap-0.5">
                            <span className="text-xs tabular-nums">{formatTime(d.startTime)}</span>
                            <span className="text-[10px] text-muted-foreground">{getLiveDuration(d.startTime)}</span>
                          </div>
                        ) : (
                          <span className="text-xs text-muted-foreground">-</span>
                        )}
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  )
}
