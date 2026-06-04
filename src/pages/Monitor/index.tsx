import { HistoryIcon, ListVideoIcon, PlusIcon, PlayIcon, SquareIcon, Trash2Icon, Loader2Icon, PencilIcon, BarChart3Icon, ExternalLinkIcon, MonitorIcon, ChevronLeftIcon, ChevronRightIcon, TrendingUpIcon, BellIcon, FlameIcon, RefreshCwIcon } from 'lucide-react'
import React, { useEffect, useMemo, useState } from 'react'
import { useNavigate } from 'react-router'
import { IPC_CHANNELS } from 'shared/ipcChannels'
import { Title } from '@/components/common/Title'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Switch } from '@/components/ui/switch'
import { Label } from '@/components/ui/label'
import { useToast } from '@/hooks/useToast'
import { useMonitorActions, useMonitorEvents, useMonitorStore, useMonitorSync } from '@/hooks/useMonitor'

const platformLabels: Record<MonitorPlatform, string> = {
  douyin: '抖音',
  buyin: '巨量百应',
  kuaishou: '快手',
  wxchannel: '视频号',
  taobao: '淘宝',
  bilibili: 'B站',
  huya: '虎牙',
  douyu: '斗鱼',
  xiaohongshu: '小红书',
}

function formatNumber(n: number | undefined | null): string {
  if (n == null) return '-'
  if (n >= 10000) return (n / 10000).toFixed(1) + '万'
  return n.toLocaleString()
}

export default function MonitorPage() {
  const targets = useMonitorStore(s => s.targets)
  const monitoringIds = useMonitorStore(s => s.monitoringIds)
  const statuses = useMonitorStore(s => s.statuses)
  const synced = useMonitorStore(s => s.synced)
  const navigate = useNavigate()
  const { loadHistory } = useMonitorEvents()
  useMonitorSync()
  const { handleAddTarget, handleStartMonitor, handleStopMonitor, handleRemoveTarget, handleUpdateTarget } = useMonitorActions()
  const { toast } = useToast()
  const [loadingMap, setLoadingMap] = useState<Record<string, boolean>>({})
  const [page, setPage] = useState(1)
  const [pushDialogTarget, setPushDialogTarget] = useState<LiveMonitorTarget | null>(null)
  const [activeTab, setActiveTab] = useState<'monitors' | 'hot'>('monitors')
  const [hotRooms, setHotRooms] = useState<any[]>([])
  const [hotLoading, setHotLoading] = useState(false)
  const PAGE_SIZE = 15

  const paginatedTargets = useMemo(() => {
    const start = (page - 1) * PAGE_SIZE
    return targets.slice(start, start + PAGE_SIZE)
  }, [targets, page])

  const totalPages = Math.max(1, Math.ceil(targets.length / PAGE_SIZE))

  useEffect(() => {
    loadHistory()
  }, [])

  // 定期刷新直播状态（实时同步，5 秒一次）
  useEffect(() => {
    if (!synced) return
    const interval = setInterval(async () => {
      const ids = useMonitorStore.getState().monitoringIds
      for (const targetId of ids) {
        try {
          const status = await window.ipcRenderer.invoke(IPC_CHANNELS.tasks.monitor.getStatus, targetId)
          useMonitorStore.getState().setStatus(targetId, status || (statuses[targetId] || null))
        } catch {}
      }
    }, 5000)
    return () => clearInterval(interval)
  }, [synced])

  const monitoringCount = monitoringIds.length

  const onToggleMonitor = async (targetId: string) => {
    if (monitoringIds.includes(targetId)) {
      await handleStopMonitor(targetId)
    } else {
      setLoadingMap(prev => ({ ...prev, [targetId]: true }))
      const result = await handleStartMonitor(targetId)
      setLoadingMap(prev => ({ ...prev, [targetId]: false }))
      if (result && !result.ok && result.error) {
        toast.error(result.error)
      }
    }
  }

  const loadHotRooms = async () => {
    setHotLoading(true)
    try {
      const rooms = await window.ipcRenderer.invoke(IPC_CHANNELS.tasks.monitor.discoverHot, 'douyin')
      setHotRooms(rooms || [])
    } catch {}
    setHotLoading(false)
  }

  const handleAddHotRoom = async (room: any) => {
    try {
      if (room.source === 'history' && !room.url) {
        toast.error(`"${room.hostName}" 是历史热门主播，请手动添加直播间 URL`)
        return
      }
      await handleAddTarget({
        platform: room.platform || 'douyin',
        url: room.url || `https://live.douyin.com/${room.roomId}`,
        hostName: room.hostName,
        alias: room.hostName,
      } as LiveMonitorTarget)
      toast.success(`已添加监控: ${room.hostName}`)
    } catch (e: any) {
      toast.error(e.message || '添加失败')
    }
  }

  return (
    <div className="container py-8 space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <Title title="开播监控" description="监控主播的直播状态" />
        </div>
        <div className="flex items-center gap-2">
          <Button variant="outline" size="sm" onClick={() => navigate('/monitor/dashboard')}>
            <MonitorIcon className="mr-1.5 h-4 w-4" />
            大屏展示
          </Button>
          <Button variant="outline" size="sm" onClick={() => navigate('/monitor/data')}>
            <BarChart3Icon className="mr-1.5 h-4 w-4" />
            直播间数据
          </Button>
          <Button variant="outline" size="sm" onClick={() => navigate('/monitor/history')}>
            <HistoryIcon className="mr-1.5 h-4 w-4" />
            监控历史
          </Button>
          <Button variant="outline" size="sm" onClick={() => navigate('/business-data')}>
            <TrendingUpIcon className="mr-1.5 h-4 w-4" />
            经营数据
          </Button>
          <Button size="sm" onClick={() => navigate('/monitor/add')}>
            <PlusIcon className="mr-1.5 h-4 w-4" />
            添加监控
          </Button>
        </div>
      </div>

      {/* Tab 切换 */}
      <div className="flex gap-2">
        <Button
          variant={activeTab === 'monitors' ? 'default' : 'outline'}
          size="sm"
          onClick={() => setActiveTab('monitors')}
        >
          <MonitorIcon className="mr-1.5 h-4 w-4" />
          我的监控
        </Button>
        <Button
          variant={activeTab === 'hot' ? 'default' : 'outline'}
          size="sm"
          onClick={() => {
            setActiveTab('hot')
            if (hotRooms.length === 0) loadHotRooms()
          }}
        >
          <FlameIcon className="mr-1.5 h-4 w-4" />
          热门发现
        </Button>
      </div>

      {activeTab === 'monitors' ? (
      <>
      <div className="grid grid-cols-2 gap-4">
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
            <div className="flex items-center gap-3">
              <Button onClick={() => navigate('/monitor/add')}>
                <PlusIcon className="mr-1.5 h-4 w-4" />
                添加第一个监控
              </Button>
              <Button variant="outline" onClick={() => navigate('/business-data')}>
                <TrendingUpIcon className="mr-1.5 h-4 w-4" />
                经营数据采集
              </Button>
            </div>
          </CardContent>
        </Card>
      ) : (
        <div className="rounded-lg border bg-card">
          <table className="w-full">
            <thead>
              <tr className="border-b text-xs text-muted-foreground">
                <th className="text-left py-3 px-4 font-medium">状态</th>
                <th className="text-left py-3 px-4 font-medium">主播</th>
                <th className="text-left py-3 px-4 font-medium">平台</th>
                <th className="text-left py-3 px-4 font-medium">直播间标题</th>
                <th className="text-center py-3 px-4 font-medium">观看</th>
                <th className="text-center py-3 px-4 font-medium">点赞</th>
                <th className="text-center py-3 px-4 font-medium">开播时间</th>
                <th className="text-right py-3 px-4 font-medium">操作</th>
              </tr>
            </thead>
            <tbody>
              {paginatedTargets.map(target => {
                const status = statuses[target.id]
                const isLiving = status?.type === 'live_start' || status?.type === 'data_snapshot' || !!status?.data?.isLiving
                const isMonitoring = monitoringIds.includes(target.id)
                const isLoading = loadingMap[target.id]
                const isError = status?.type === 'error'

                return (
                  <tr
                    key={target.id}
                    className={`border-b last:border-0 hover:bg-muted/50 transition-colors ${isLiving ? 'bg-green-500/5' : ''}`}
                  >
                    <td className="py-3 px-4">
                      <div className="flex items-center gap-2">
                        <div className={`w-2 h-2 rounded-full flex-shrink-0 ${isLiving ? 'bg-green-500 animate-pulse' : isMonitoring ? 'bg-blue-400' : 'bg-gray-300'}`} />
                        {isLiving && (
                          <Badge variant="outline" className="text-[10px] px-1.5 py-0 h-5 text-green-500 border-green-500/50">
                            LIVE
                          </Badge>
                        )}
                        {isMonitoring && !isLiving && (
                          <Badge variant="outline" className="text-[10px] px-1.5 py-0 h-5 text-blue-500 border-blue-500/50">
                            监控
                          </Badge>
                        )}
                      </div>
                    </td>
                    <td className="py-3 px-4">
                      <div className="flex items-center gap-2">
                        <button
                          className="font-medium text-sm hover:text-primary hover:underline transition-colors cursor-pointer text-left"
                          onClick={() => navigate(`/monitor/data/${target.id}`)}
                        >
                          {target.alias || target.hostName || '未知'}
                        </button>
                        <a
                          href={target.url}
                          target="_blank"
                          rel="noreferrer"
                          className="text-muted-foreground hover:text-foreground transition-colors"
                          onClick={e => e.stopPropagation()}
                        >
                          <ExternalLinkIcon className="h-3 w-3" />
                        </a>
                      </div>
                      <div className="text-[10px] text-muted-foreground mt-0.5 truncate max-w-[180px]">{target.url}</div>
                    </td>
                    <td className="py-3 px-4">
                      <Badge variant="secondary" className="text-[10px] px-1.5 py-0 h-5">
                        {platformLabels[target.platform]}
                      </Badge>
                    </td>
                    <td className="py-3 px-4 max-w-[200px]">
                      <span className="text-xs truncate block">
                        {isLiving ? (status?.data?.title || status?.data?.roomName || '-') : '-'}
                      </span>
                    </td>
                    <td className="py-3 px-4 text-center">
                      <span className="text-xs tabular-nums">{isLiving ? formatNumber(status?.data?.viewerCount) : '-'}</span>
                    </td>
                    <td className="py-3 px-4 text-center">
                      <span className="text-xs tabular-nums">{isLiving ? formatNumber(status?.data?.likeCount) : '-'}</span>
                    </td>
                    <td className="py-3 px-4 text-center">
                      <span className="text-xs text-muted-foreground">
                        {isLiving && status?.data?.startTime
                          ? new Date(status.data.startTime).toLocaleTimeString()
                          : '-'}
                      </span>
                    </td>
                    <td className="py-3 px-4 text-right">
                      <div className="flex items-center justify-end gap-1">
                        <Button
                          variant="ghost"
                          size="sm"
                          className="h-7 px-2"
                          onClick={() => onToggleMonitor(target.id)}
                          disabled={isLoading}
                        >
                          {isLoading ? (
                            <Loader2Icon className="h-3.5 w-3.5 animate-spin" />
                          ) : isMonitoring ? (
                            <SquareIcon className="h-3.5 w-3.5 text-orange-500" />
                          ) : (
                            <PlayIcon className="h-3.5 w-3.5 text-green-500" />
                          )}
                        </Button>
                        {isLiving && (
                          <Button
                            variant="ghost"
                            size="sm"
                            className="h-7 px-2"
                            onClick={() => navigate(`/monitor/data/${target.id}`)}
                          >
                            <BarChart3Icon className="h-3.5 w-3.5" />
                          </Button>
                        )}
                        <Button
                          variant="ghost"
                          size="sm"
                          className="h-7 px-2"
                          onClick={() => navigate(`/monitor/history?targetId=${target.id}`)}
                          title="查看该主播的历史记录"
                        >
                          <HistoryIcon className="h-3.5 w-3.5" />
                        </Button>
                        <Button
                          variant="ghost"
                          size="sm"
                          className="h-7 px-2"
                          onClick={() => setPushDialogTarget(target)}
                          title="推送设置"
                        >
                          <BellIcon className="h-3.5 w-3.5" />
                        </Button>
                        <Button
                          variant="ghost"
                          size="sm"
                          className="h-7 px-2"
                          onClick={() => navigate(`/monitor/edit/${target.id}`)}
                        >
                          <PencilIcon className="h-3.5 w-3.5" />
                        </Button>
                        <Button
                          variant="ghost"
                          size="sm"
                          className="h-7 px-2"
                          onClick={() => handleRemoveTarget(target.id)}
                        >
                          <Trash2Icon className="h-3.5 w-3.5 text-red-500" />
                        </Button>
                      </div>
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
          {totalPages > 1 && (
            <div className="flex items-center justify-between px-4 py-3 border-t bg-muted/20">
              <span className="text-xs text-muted-foreground">
                共 {targets.length} 条，第 {page}/{totalPages} 页
              </span>
              <div className="flex items-center gap-1">
                <Button
                  variant="outline"
                  size="sm"
                  className="h-7 px-2"
                  disabled={page <= 1}
                  onClick={() => setPage(p => Math.max(1, p - 1))}
                >
                  <ChevronLeftIcon className="h-3.5 w-3.5" />
                </Button>
                {Array.from({ length: totalPages }, (_, i) => i + 1)
                  .filter(p => p === 1 || p === totalPages || Math.abs(p - page) <= 1)
                  .map((p, idx, arr) => {
                    const showEllipsis = idx > 0 && p - arr[idx - 1] > 1
                    return (
                      <React.Fragment key={p}>
                        {showEllipsis && <span className="text-xs text-muted-foreground px-1">…</span>}
                        <Button
                          variant={p === page ? 'default' : 'outline'}
                          size="sm"
                          className="h-7 w-7 p-0 text-xs"
                          onClick={() => setPage(p)}
                        >
                          {p}
                        </Button>
                      </React.Fragment>
                    )
                  })}
                <Button
                  variant="outline"
                  size="sm"
                  className="h-7 px-2"
                  disabled={page >= totalPages}
                  onClick={() => setPage(p => Math.min(totalPages, p + 1))}
                >
                  <ChevronRightIcon className="h-3.5 w-3.5" />
                </Button>
              </div>
            </div>
          )}
        </div>
      )}

      <Dialog open={!!pushDialogTarget} onOpenChange={v => !v && setPushDialogTarget(null)}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <BellIcon className="h-4 w-4" />
              推送配置
            </DialogTitle>
            <DialogDescription>
              配置「{pushDialogTarget?.alias || pushDialogTarget?.hostName || ''}」的推送通知
            </DialogDescription>
          </DialogHeader>
          {pushDialogTarget && (
            <div className="space-y-5 py-3">
              <div className="flex items-center justify-between">
                <div>
                  <Label className="font-medium">开播推送</Label>
                  <p className="text-xs text-muted-foreground mt-0.5">
                    开播时推送主播名称、开播时间、直播间标题
                  </p>
                </div>
                <Switch
                  checked={!!pushDialogTarget.notifyOnLiveStart}
                  onCheckedChange={async v => {
                    await handleUpdateTarget(pushDialogTarget.id, { notifyOnLiveStart: v })
                    setPushDialogTarget(prev => prev ? { ...prev, notifyOnLiveStart: v } : null)
                    toast.success(v ? '已开启开播推送' : '已关闭开播推送')
                  }}
                />
              </div>
              <div className="flex items-center justify-between">
                <div>
                  <Label className="font-medium">下播推送</Label>
                  <p className="text-xs text-muted-foreground mt-0.5">
                    下播时推送主播名称、下播时间、直播时长、GMV
                  </p>
                </div>
                <Switch
                  checked={!!pushDialogTarget.notifyOnLiveEnd}
                  onCheckedChange={async v => {
                    await handleUpdateTarget(pushDialogTarget.id, { notifyOnLiveEnd: v })
                    setPushDialogTarget(prev => prev ? { ...prev, notifyOnLiveEnd: v } : null)
                    toast.success(v ? '已开启下播推送' : '已关闭下播推送')
                  }}
                />
              </div>
              <div className="flex items-center justify-between">
                <div>
                  <Label className="font-medium">直播回顾推送</Label>
                  <p className="text-xs text-muted-foreground mt-0.5">
                    AI 分析完成后自动推送（回顾生成需一定时间，请耐心等待）
                  </p>
                </div>
                <Switch
                  checked={!!pushDialogTarget.notifyOnReview}
                  onCheckedChange={async v => {
                    await handleUpdateTarget(pushDialogTarget.id, { notifyOnReview: v })
                    setPushDialogTarget(prev => prev ? { ...prev, notifyOnReview: v } : null)
                    toast.success(v ? '已开启回顾推送' : '已关闭回顾推送')
                  }}
                />
              </div>
            </div>
          )}
        </DialogContent>
      </Dialog>
      </>
      ) : (
      /* 热门发现 Tab */
      <div className="space-y-4">
        <div className="flex items-center justify-between">
          <span className="text-sm text-muted-foreground">发现当前热门直播间，一键添加监控</span>
          <Button variant="outline" size="sm" onClick={loadHotRooms} disabled={hotLoading}>
            <RefreshCwIcon className={`mr-1.5 h-4 w-4 ${hotLoading ? 'animate-spin' : ''}`} />
            刷新
          </Button>
        </div>
        {hotLoading ? (
          <Card>
            <CardContent className="flex items-center justify-center py-12">
              <Loader2Icon className="h-8 w-8 animate-spin text-muted-foreground" />
            </CardContent>
          </Card>
        ) : hotRooms.length === 0 ? (
          <Card className="border-dashed">
            <CardContent className="py-12 text-center">
              <FlameIcon className="mx-auto h-10 w-10 text-muted-foreground/50 mb-4" />
              <p className="text-muted-foreground">暂无热门直播间数据，点击刷新重试</p>
            </CardContent>
          </Card>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
            {hotRooms.map((room, i) => (
              <Card key={i} className="hover:shadow-md transition-shadow">
                <CardContent className="p-4">
                  <div className="flex items-start justify-between mb-2">
                    <div className="flex-1 min-w-0">
                      <p className="font-medium text-sm truncate">{room.hostName}</p>
                      <p className="text-xs text-muted-foreground mt-0.5">{room.category}</p>
                    </div>
                    <div className="flex items-center gap-1.5">
                      {room.source === 'api' && room.isLiving && (
                        <Badge variant="outline" className="text-[10px] px-1.5 py-0 h-5 text-green-500 border-green-500/50">
                          LIVE
                        </Badge>
                      )}
                      {room.source === 'history' && (
                        <Badge variant="outline" className="text-[10px] px-1.5 py-0 h-5 text-blue-500 border-blue-500/50">
                          历史
                        </Badge>
                      )}
                      <Badge className="text-[10px] bg-orange-500/10 text-orange-600 border-orange-500/30">
                        <FlameIcon className="h-3 w-3 mr-0.5" />
                        {room.heatScore > 0 ? room.heatScore : '-'}
                      </Badge>
                    </div>
                  </div>
                  <div className="flex items-center justify-between">
                    <span className="text-xs text-muted-foreground">
                      {room.source === 'history' ? '基于监控历史数据' : room.viewerCount > 0 ? `${formatNumber(room.viewerCount)} 观看` : ''}
                    </span>
                    {room.source !== 'history' ? (
                      <Button
                        variant="outline"
                        size="sm"
                        className="h-7 text-xs"
                        onClick={() => handleAddHotRoom(room)}
                      >
                        <PlusIcon className="h-3 w-3 mr-1" />
                        添加监控
                      </Button>
                    ) : (
                      <Button
                        variant="outline"
                        size="sm"
                        className="h-7 text-xs"
                        onClick={() => navigate('/monitor/add')}
                      >
                        <PlusIcon className="h-3 w-3 mr-1" />
                        手动添加
                      </Button>
                    )}
                  </div>
                </CardContent>
              </Card>
            ))}
          </div>
        )}
      </div>
      )}
    </div>
  )
}
