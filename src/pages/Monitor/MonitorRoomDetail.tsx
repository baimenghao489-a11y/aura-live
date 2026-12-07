import { ArrowLeftIcon, ExternalLinkIcon, EyeIcon, HeartIcon, UsersIcon, ClockIcon, StarIcon, HistoryIcon, PlayIcon, ChevronDownIcon, TrendingUpIcon, MonitorIcon } from 'lucide-react'
import React, { useEffect, useRef, useState } from 'react'
import { useNavigate, useParams } from 'react-router'
import { Title } from '@/components/common/Title'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent } from '@/components/ui/card'
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from '@/components/ui/collapsible'
import { useMonitorStore } from '@/hooks/useMonitor'
import { IPC_CHANNELS } from 'shared/ipcChannels'
import RealtimePanel from './RealtimePanel'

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

function formatDuration(seconds: number): string {
  const h = Math.floor(seconds / 3600)
  const m = Math.floor((seconds % 3600) / 60)
  if (h > 0) return `${h}时${m}分`
  return `${m}分`
}

export default function MonitorRoomDetailPage() {
  const { targetId } = useParams<{ targetId: string }>()
  const navigate = useNavigate()
  const targets = useMonitorStore(s => s.targets)
  const statuses = useMonitorStore(s => s.statuses)
  const [roomData, setRoomData] = useState<LiveRoomData | null>(null)
  const [wsMessages, setWsMessages] = useState<WSRealtimeMessage[]>([])
  const [wsOnlineCount, setWsOnlineCount] = useState(0)
  const [showRealtime, setShowRealtime] = useState(true)
  const [compassTraffic, setCompassTraffic] = useState<LiveTrafficStats | null>(null)
  const [compassConversion, setCompassConversion] = useState<LiveConversionStats | null>(null)
  const [compassPaidTraffic, setCompassPaidTraffic] = useState<LivePaidTrafficStats | null>(null)

  const maxLikeCount = useRef(0)
  const maxFollowerCount = useRef(0)
  const maxViewerCount = useRef(0)
  const currentRoomId = useRef('')

  const target = targets.find(t => t.id === targetId)
  const status = targetId ? statuses[targetId] : null
  const isLive = status?.type === 'live_start' && status.data?.isLiving

  const statusRoomId = (status?.data as any)?.roomId || ''
  if (statusRoomId && !currentRoomId.current) currentRoomId.current = statusRoomId

  const fetchRoomData = async () => {
    try {
      const dataList: LiveRoomData[] = await window.ipcRenderer.invoke(IPC_CHANNELS.tasks.monitor.getRoomData)
      const found = dataList.find(d => d.targetId === targetId)
      if (found) {
        if (found.roomId) currentRoomId.current = found.roomId
        const likeCount = found.likeCount || 0
        const followerCount = found.followerCount || 0
        const viewerCount = found.viewerCount || 0
        if (likeCount > maxLikeCount.current) maxLikeCount.current = likeCount
        if (followerCount > maxFollowerCount.current) maxFollowerCount.current = followerCount
        if (viewerCount > maxViewerCount.current) maxViewerCount.current = viewerCount
        setRoomData(found)
      }
    } catch {} 
  }

  useEffect(() => {
    setWsMessages([])
    setWsOnlineCount(0)
    setRoomData(null)
    currentRoomId.current = ''
    maxLikeCount.current = 0
    maxFollowerCount.current = 0
    maxViewerCount.current = 0
    fetchRoomData()
    const interval = setInterval(fetchRoomData, 10000)
    return () => clearInterval(interval)
  }, [targetId])

  const wsCallbackRef = useRef<((evt: unknown) => void) | null>(null)
  wsCallbackRef.current = (evt: unknown) => {
    const e = evt as WSRealtimeEvent
    if (!e?.targetId || !currentRoomId.current) return
    if (e.targetId !== currentRoomId.current) return
    setWsMessages(prev => [...prev, ...(e.messages || [])].slice(-200))
    if (e.onlineCount) setWsOnlineCount(e.onlineCount)
  }

  useEffect(() => {
    const remove = window.ipcRenderer.on(IPC_CHANNELS.tasks.monitor.wsEvent, (...args: unknown[]) => {
      wsCallbackRef.current?.(args[0])
    })
    return () => { remove() }
  }, [])

  useEffect(() => {
    const remove = window.ipcRenderer.on(IPC_CHANNELS.tasks.monitor.compassRealtimeData, (...args: unknown[]) => {
      const data = args[0] as any
      if (data?.trafficStats) setCompassTraffic(data.trafficStats)
      if (data?.conversionStats) setCompassConversion(data.conversionStats)
      if (data?.paidTrafficStats) setCompassPaidTraffic(data.paidTrafficStats)
    })
    return () => { remove() }
  }, [])

  const baseInfo = roomData || status?.data || target
  const hostName = (baseInfo as any)?.hostName || target?.alias || target?.hostName || '未知主播'
  const platform: MonitorPlatform = (baseInfo as any)?.platform || target?.platform || 'douyin'
  const rawViewer = (baseInfo as any)?.viewerCount || 0
  const rawLike = (baseInfo as any)?.likeCount || 0
  const rawFollower = (baseInfo as any)?.followerCount || 0
  const startTime = (baseInfo as any)?.startTime
  const title = (baseInfo as any)?.title || (baseInfo as any)?.roomName || ''
  const avatarUrl = (baseInfo as any)?.userAvatarUrl
  const streamUrls: LiveStreamUrl[] = (baseInfo as any)?.streamUrls || []

  const viewerCount = maxViewerCount.current > rawViewer ? maxViewerCount.current : rawViewer
  const liveViewerCount = wsOnlineCount || viewerCount
  const likeCount = maxLikeCount.current > rawLike ? maxLikeCount.current : rawLike
  const followerCount = maxFollowerCount.current > rawFollower ? maxFollowerCount.current : rawFollower

  const leftPanel = (
    <div className="space-y-4">
      <div className="flex items-center gap-3">
        {avatarUrl ? (
          <img src={avatarUrl} alt="" className="w-14 h-14 rounded-full ring-2 ring-border object-cover"
            onError={e => { (e.target as HTMLImageElement).style.display = 'none' }}
          />
        ) : (
          <div className="w-14 h-14 rounded-full bg-muted ring-2 ring-border flex items-center justify-center">
            <UsersIcon className="h-7 w-7 text-muted-foreground" />
          </div>
        )}
        <div className="min-w-0">
          <div className="flex items-center gap-2 flex-wrap">
            <span className="text-lg font-semibold truncate">{hostName}</span>
            {isLive && (
              <Badge variant="outline" className="text-green-500 border-green-500/50 text-[10px] px-1.5">
                <span className="w-1.5 h-1.5 rounded-full bg-green-500 mr-1 inline-block animate-pulse" />
                LIVE
              </Badge>
            )}
            <Badge variant="secondary" className="text-[10px] px-1.5">{platformLabels[platform]}</Badge>
          </div>
          {title && <p className="text-sm text-muted-foreground mt-0.5 line-clamp-2">{title}</p>}
        </div>
      </div>

      <div className="grid grid-cols-2 gap-2">
        <div className="rounded-lg bg-muted/30 p-3 text-center">
          <EyeIcon className="h-4 w-4 mx-auto mb-1 text-blue-500" />
          <div className="text-xl font-bold tabular-nums leading-none">{formatNumber(liveViewerCount)}</div>
          <div className="text-[10px] text-muted-foreground mt-1">当前观看</div>
        </div>
        <div className="rounded-lg bg-muted/30 p-3 text-center">
          <HeartIcon className="h-4 w-4 mx-auto mb-1 text-red-500" />
          <div className="text-xl font-bold tabular-nums leading-none">{formatNumber(likeCount)}</div>
          <div className="text-[10px] text-muted-foreground mt-1">累计点赞</div>
        </div>
        <div className="rounded-lg bg-muted/30 p-3 text-center">
          <UsersIcon className="h-4 w-4 mx-auto mb-1 text-purple-500" />
          <div className="text-xl font-bold tabular-nums leading-none">{formatNumber(followerCount)}</div>
          <div className="text-[10px] text-muted-foreground mt-1">粉丝数</div>
        </div>
        <div className="rounded-lg bg-muted/30 p-3 text-center">
          <ClockIcon className="h-4 w-4 mx-auto mb-1 text-amber-500" />
          <div className="text-xl font-bold tabular-nums leading-none">
            {startTime ? formatDuration(Math.floor((Date.now() - startTime) / 1000)) : '-'}
          </div>
          <div className="text-[10px] text-muted-foreground mt-1">
            {startTime ? new Date(startTime).toLocaleTimeString() : '开播时间'}
          </div>
        </div>
      </div>

      {(compassTraffic || compassConversion) && (
        <div className="border-t pt-2 mt-1">
          <div className="flex items-center gap-1.5 text-xs font-medium text-muted-foreground">
            <TrendingUpIcon className="h-3.5 w-3.5 flex-shrink-0" />
            <span>罗盘数据已接入</span>
            {compassConversion?.payAmt != null && compassConversion.payAmt > 0 && (
              <span className="text-blue-500 font-bold ml-1">¥{compassConversion.payAmt.toFixed(0)}</span>
            )}
          </div>
        </div>
      )}

      {streamUrls.length > 0 && (
        <Collapsible>
          <CollapsibleTrigger className="flex items-center gap-2 text-xs text-muted-foreground hover:text-foreground transition-colors w-full py-1">
            <PlayIcon className="h-3.5 w-3.5 flex-shrink-0" />
            <span>推流地址（{streamUrls.length}）</span>
            <ChevronDownIcon className="h-3 w-3 ml-auto" />
          </CollapsibleTrigger>
          <CollapsibleContent className="mt-2 space-y-1">
            {streamUrls.map((s, i) => (
              <div key={i} className="flex items-center gap-2 text-xs text-muted-foreground font-mono bg-muted/20 rounded px-2 py-1">
                <Badge variant="outline" className="text-[10px] px-1 py-0 h-4 flex-shrink-0">{s.quality}</Badge>
                <span className="truncate">{s.url}</span>
              </div>
            ))}
          </CollapsibleContent>
        </Collapsible>
      )}
    </div>
  )

  return (
    <div className="container py-8 space-y-6 max-w-6xl">
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-4">
          <Button variant="ghost" size="icon" onClick={() => navigate('/monitor/data')}>
            <ArrowLeftIcon className="h-5 w-5" />
          </Button>
          <Title title={hostName} description="直播间详细数据" />
        </div>
        <div className="flex items-center gap-2">
          <Button
            variant="outline" size="sm"
            onClick={() => navigate(`/monitor/history?targetId=${targetId}`)}
          >
            <HistoryIcon className="mr-1.5 h-4 w-4" />
            历史记录
          </Button>
          <Button
            variant="outline" size="sm"
            onClick={() => navigate(`/monitor/big-screen/${targetId}`)}
          >
            <MonitorIcon className="mr-1.5 h-4 w-4" />
            大屏模式
          </Button>
          {target?.url && (
            <Button variant="ghost" size="sm" asChild>
              <a href={target.url} target="_blank" rel="noreferrer">
                <ExternalLinkIcon className="h-4 w-4" />
              </a>
            </Button>
          )}
        </div>
      </div>

      {isLive ? (
        <div className="flex gap-6">
          <div className="w-[340px] flex-shrink-0 space-y-4">
            <Card className="border-green-500/50">
              <CardContent className="pt-5">
                {leftPanel}
              </CardContent>
            </Card>
          </div>
          <div className="flex-1 min-w-0">
            <Card className="h-full border-green-500/30">
              <CardContent className="pt-5 flex flex-col h-full">
                <div className="flex gap-1 mb-4 border-b pb-2">
                  <button
                    className={`px-3 py-1.5 text-sm font-medium rounded-t transition-colors ${showRealtime ? 'text-foreground border-b-2 border-primary' : 'text-muted-foreground hover:text-foreground'}`}
                    onClick={() => setShowRealtime(true)}
                  >
                    实时互动
                  </button>
                  <button
                    className={`px-3 py-1.5 text-sm font-medium rounded-t transition-colors ${!showRealtime ? 'text-foreground border-b-2 border-primary' : 'text-muted-foreground hover:text-foreground'}`}
                    onClick={() => setShowRealtime(false)}
                  >
                    <TrendingUpIcon className="h-3.5 w-3.5 inline mr-1" />
                    罗盘数据
                  </button>
                </div>
                {showRealtime ? (
                  <div className="flex-1">
                    <RealtimePanel
                      open={true}
                      onOpenChange={() => {}}
                      messages={wsMessages}
                      onlineCount={wsOnlineCount}
                      fixedHeight
                    />
                  </div>
                ) : (
                  <div className="flex-1 overflow-auto space-y-4">
                    {compassConversion ? (
                      <>
                        {/* 交易指标 */}
                        <div>
                          <h4 className="text-xs font-medium text-muted-foreground mb-2">交易指标</h4>
                          <div className="grid grid-cols-4 gap-3">
                            <div className="rounded-lg bg-blue-500/5 border border-blue-500/10 p-3 text-center">
                              <div className="text-xs text-muted-foreground mb-1">成交金额</div>
                              <div className="text-lg font-bold text-blue-600">{compassConversion.payAmt > 0 ? `¥${compassConversion.payAmt.toFixed(0)}` : '-'}</div>
                            </div>
                            <div className="rounded-lg bg-blue-500/5 border border-blue-500/10 p-3 text-center">
                              <div className="text-xs text-muted-foreground mb-1">UV 价值</div>
                              <div className="text-lg font-bold">{compassConversion.uvValue.toFixed(2)}</div>
                            </div>
                            <div className="rounded-lg bg-blue-500/5 border border-blue-500/10 p-3 text-center">
                              <div className="text-xs text-muted-foreground mb-1">客单价</div>
                              <div className="text-lg font-bold">{compassConversion.avgOrderPrice > 0 ? `¥${compassConversion.avgOrderPrice.toFixed(2)}` : '-'}</div>
                            </div>
                            <div className="rounded-lg bg-blue-500/5 border border-blue-500/10 p-3 text-center">
                              <div className="text-xs text-muted-foreground mb-1">GPM</div>
                              <div className="text-lg font-bold">{compassConversion.gpm > 0 ? compassConversion.gpm.toFixed(2) : '-'}</div>
                            </div>
                          </div>
                        </div>
                        {/* 用户指标 */}
                        <div>
                          <h4 className="text-xs font-medium text-muted-foreground mb-2">用户指标</h4>
                          <div className="grid grid-cols-4 gap-3">
                            <div className="rounded-lg bg-green-500/5 border border-green-500/10 p-3 text-center">
                              <div className="text-xs text-muted-foreground mb-1">成交人数</div>
                              <div className="text-lg font-bold">{compassConversion.payUcnt > 0 ? compassConversion.payUcnt : '-'}</div>
                            </div>
                            <div className="rounded-lg bg-green-500/5 border border-green-500/10 p-3 text-center">
                              <div className="text-xs text-muted-foreground mb-1">成交单数</div>
                              <div className="text-lg font-bold">{compassConversion.payCnt > 0 ? compassConversion.payCnt : '-'}</div>
                            </div>
                            <div className="rounded-lg bg-green-500/5 border border-green-500/10 p-3 text-center">
                              <div className="text-xs text-muted-foreground mb-1">在线人数</div>
                              <div className="text-lg font-bold">{compassConversion.onlineUserCnt > 0 ? compassConversion.onlineUserCnt : '-'}</div>
                            </div>
                            <div className="rounded-lg bg-green-500/5 border border-green-500/10 p-3 text-center">
                              <div className="text-xs text-muted-foreground mb-1">新增粉丝</div>
                              <div className="text-lg font-bold">{compassConversion.incrFansCnt > 0 ? compassConversion.incrFansCnt : '-'}</div>
                            </div>
                          </div>
                        </div>
                        {/* 流量效率 */}
                        <div>
                          <h4 className="text-xs font-medium text-muted-foreground mb-2">流量效率</h4>
                          <div className="grid grid-cols-4 gap-3">
                            <div className="rounded-lg bg-purple-500/5 border border-purple-500/10 p-3 text-center">
                              <div className="text-xs text-muted-foreground mb-1">曝光-观看率</div>
                              <div className="text-lg font-bold">{compassConversion.viewingRate > 0 ? `${compassConversion.viewingRate.toFixed(1)}%` : '-'}</div>
                            </div>
                            <div className="rounded-lg bg-purple-500/5 border border-purple-500/10 p-3 text-center">
                              <div className="text-xs text-muted-foreground mb-1">转化率</div>
                              <div className="text-lg font-bold">{compassConversion.orderConversionRate > 0 ? `${compassConversion.orderConversionRate.toFixed(1)}%` : '-'}</div>
                            </div>
                            <div className="rounded-lg bg-purple-500/5 border border-purple-500/10 p-3 text-center">
                              <div className="text-xs text-muted-foreground mb-1">互动率</div>
                              <div className="text-lg font-bold">{compassConversion.interactionRate > 0 ? `${compassConversion.interactionRate.toFixed(1)}%` : '-'}</div>
                            </div>
                            <div className="rounded-lg bg-purple-500/5 border border-purple-500/10 p-3 text-center">
                              <div className="text-xs text-muted-foreground mb-1">人均时长</div>
                              <div className="text-lg font-bold">{compassConversion.perCapitaViewingTime > 0 ? `${Math.floor(compassConversion.perCapitaViewingTime / 60)}分${Math.round(compassConversion.perCapitaViewingTime % 60)}秒` : '-'}</div>
                            </div>
                          </div>
                        </div>
                      </>
                    ) : (
                      <div className="flex items-center justify-center h-40 text-sm text-muted-foreground">
                        等待罗盘数据接入...
                      </div>
                    )}
                    {/* 流量来源 */}
                    {compassTraffic && (
                      <div>
                        <h4 className="text-xs font-medium text-muted-foreground mb-2">流量来源</h4>
                        <div className="grid grid-cols-2 gap-4">
                          <div className="space-y-2">
                            {[
                              { label: '直播推荐', ratio: compassTraffic.feedRatio, pv: compassTraffic.feedPV, color: 'bg-blue-500' },
                              { label: '搜索', ratio: compassTraffic.searchRatio, pv: compassTraffic.searchPV, color: 'bg-orange-500' },
                              { label: '短视频', ratio: compassTraffic.videoRatio, pv: compassTraffic.videoPV, color: 'bg-green-500' },
                            ].map(item => (
                              <div key={item.label} className="flex items-center gap-3">
                                <span className="w-16 text-xs text-muted-foreground text-right">{item.label}</span>
                                <div className="flex-1 h-4 bg-muted rounded-full overflow-hidden">
                                  <div className={`h-full ${item.color} rounded-full transition-all duration-500`} style={{ width: `${Math.max(item.ratio, 0.5)}%` }} />
                                </div>
                                <span className="w-14 text-xs text-right font-medium">{item.ratio}%</span>
                                <span className="w-16 text-xs text-muted-foreground text-right">{formatNumber(item.pv)}人</span>
                              </div>
                            ))}
                          </div>
                          <div className="space-y-2">
                            {[
                              { label: '广场', ratio: compassTraffic.squareRatio, pv: compassTraffic.squarePV, color: 'bg-purple-500' },
                              { label: '其他', ratio: compassTraffic.otherRatio, pv: compassTraffic.otherPV, color: 'bg-gray-400' },
                            ].map(item => (
                              <div key={item.label} className="flex items-center gap-3">
                                <span className="w-16 text-xs text-muted-foreground text-right">{item.label}</span>
                                <div className="flex-1 h-4 bg-muted rounded-full overflow-hidden">
                                  <div className={`h-full ${item.color} rounded-full transition-all duration-500`} style={{ width: `${Math.max(item.ratio, 0.5)}%` }} />
                                </div>
                                <span className="w-14 text-xs text-right font-medium">{item.ratio}%</span>
                                <span className="w-16 text-xs text-muted-foreground text-right">{formatNumber(item.pv)}人</span>
                              </div>
                            ))}
                            {compassTraffic.totalPV > 0 && (
                              <div className="flex items-center gap-3 pt-1 border-t">
                                <span className="w-16 text-xs text-muted-foreground text-right">累计观看</span>
                                <div className="flex-1" />
                                <span className="text-sm font-bold text-right">{formatNumber(compassTraffic.totalPV)}</span>
                                <span className="w-16" />
                              </div>
                            )}
                          </div>
                        </div>
                      </div>
                    )}
                    {/* 投放数据 */}
                    {compassPaidTraffic && (compassPaidTraffic.cost > 0 || compassPaidTraffic.paidRatio > 0) && (
                      <div>
                        <h4 className="text-xs font-medium text-muted-foreground mb-2">投放数据</h4>
                        <div className="grid grid-cols-4 gap-3">
                          <div className="rounded-lg bg-amber-500/5 border border-amber-500/10 p-3 text-center">
                            <div className="text-xs text-muted-foreground mb-1">投放消耗</div>
                            <div className="text-lg font-bold text-amber-600">¥{compassPaidTraffic.cost.toFixed(0)}</div>
                          </div>
                          <div className="rounded-lg bg-amber-500/5 border border-amber-500/10 p-3 text-center">
                            <div className="text-xs text-muted-foreground mb-1">付费占比</div>
                            <div className="text-lg font-bold">{compassPaidTraffic.paidRatio}%</div>
                          </div>
                          <div className="rounded-lg bg-amber-500/5 border border-amber-500/10 p-3 text-center">
                            <div className="text-xs text-muted-foreground mb-1">投放ROI</div>
                            <div className="text-lg font-bold">{compassPaidTraffic.directROI > 0 ? compassPaidTraffic.directROI.toFixed(2) : '-'}</div>
                          </div>
                          <div className="rounded-lg bg-amber-500/5 border border-amber-500/10 p-3 text-center">
                            <div className="text-xs text-muted-foreground mb-1">整体ROI</div>
                            <div className="text-lg font-bold">{compassPaidTraffic.overallROI > 0 ? compassPaidTraffic.overallROI.toFixed(2) : '-'}</div>
                          </div>
                        </div>
                      </div>
                    )}
                  </div>
                )}
              </CardContent>
            </Card>
          </div>
        </div>
      ) : (
        <Card>
          <CardContent className="pt-6">
            {leftPanel}
          </CardContent>
        </Card>
      )}
    </div>
  )
}
