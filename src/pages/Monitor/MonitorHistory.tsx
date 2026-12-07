import { ArrowLeftIcon, ClockIcon, RefreshCwIcon, XIcon, ChevronRightIcon } from 'lucide-react'
import React, { useEffect, useMemo, useState } from 'react'
import { useNavigate, useSearchParams } from 'react-router'
import { Title } from '@/components/common/Title'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { useMonitorEvents, useMonitorStore } from '@/hooks/useMonitor'

const platformLabels: Record<MonitorPlatform, string> = {
  douyin: '抖音', buyin: '巨量百应', kuaishou: '快手', wxchannel: '视频号', taobao: '淘宝',
  bilibili: 'B站', huya: '虎牙', douyu: '斗鱼', xiaohongshu: '小红书',
}

function formatDuration(ms?: number): string {
  if (!ms) return '未知'
  const seconds = Math.floor(ms / 1000)
  const h = Math.floor(seconds / 3600)
  const m = Math.floor((seconds % 3600) / 60)
  if (h > 0) return `${h}小时${m}分钟`
  return `${m}分钟`
}

function formatDate(ts: number): string {
  const d = new Date(ts)
  const now = new Date()
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate())
  const target = new Date(d.getFullYear(), d.getMonth(), d.getDate())
  const diffDays = Math.floor((today.getTime() - target.getTime()) / 86400000)
  if (diffDays === 0) return '今天'
  if (diffDays === 1) return '昨天'
  if (diffDays < 7) return `${diffDays}天前`
  return d.toLocaleDateString()
}

export default function MonitorHistoryPage() {
  const navigate = useNavigate()
  const [searchParams] = useSearchParams()
  const filterTargetId = searchParams.get('targetId') || ''

  const history = useMonitorStore(s => s.history)
  const targets = useMonitorStore(s => s.targets)
  const { loadHistory } = useMonitorEvents()
  const [loading, setLoading] = useState(false)

  useEffect(() => {
    setLoading(true)
    loadHistory().finally(() => setLoading(false))
  }, [])

  const filteredHistory = useMemo(() => {
    if (!filterTargetId) return history
    return history.filter(r => r.targetId === filterTargetId)
  }, [history, filterTargetId])

  const filterTarget = useMemo(() => {
    if (!filterTargetId) return null
    return targets.find(t => t.id === filterTargetId)
  }, [targets, filterTargetId])

  const uniqueHosts = useMemo(() => {
    const seen = new Map<string, { targetId: string; hostName: string; platform: MonitorPlatform; count: number }>()
    for (const r of history) {
      const existing = seen.get(r.targetId)
      if (existing) {
        existing.count++
      } else {
        seen.set(r.targetId, {
          targetId: r.targetId,
          hostName: r.hostName,
          platform: r.platform,
          count: 1,
        })
      }
    }
    return Array.from(seen.values()).sort((a, b) => b.count - a.count)
  }, [history])

  return (
    <div className="container py-8 space-y-6">
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-4">
          <Button variant="ghost" size="icon" onClick={() => navigate('/monitor')}>
            <ArrowLeftIcon className="h-5 w-5" />
          </Button>
          <Title
            title={filterTarget ? `历史记录 - ${filterTarget.alias || filterTarget.hostName}` : '监控历史'}
            description="查看主播的开播历史记录"
          />
        </div>
        <Button variant="outline" size="sm" onClick={() => { setLoading(true); loadHistory().finally(() => setLoading(false)) }} disabled={loading}>
          <RefreshCwIcon className={`mr-1.5 h-4 w-4 ${loading ? 'animate-spin' : ''}`} />
          刷新
        </Button>
      </div>

      {uniqueHosts.length > 0 && (
        <Card>
          <CardContent className="py-3">
            <div className="flex items-center gap-3">
              <span className="text-xs text-muted-foreground whitespace-nowrap">筛选直播间:</span>
              <Select
                value={filterTargetId || 'all'}
                onValueChange={(val) => navigate(val === 'all' ? '/monitor/history' : `/monitor/history?targetId=${val}`)}
              >
                <SelectTrigger className="w-[240px] h-8 text-xs">
                  <SelectValue placeholder="全部直播间" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all" className="text-xs">全部直播间（{history.length}）</SelectItem>
                  {uniqueHosts.map(host => (
                    <SelectItem key={host.targetId} value={host.targetId} className="text-xs">
                      {host.hostName}（{platformLabels[host.platform] || host.platform}）— {host.count} 次
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              {filterTargetId && (
                <Button
                  variant="ghost"
                  size="sm"
                  className="h-7 px-2 text-muted-foreground"
                  onClick={() => navigate('/monitor/history')}
                >
                  <XIcon className="h-3.5 w-3.5" />
                </Button>
              )}
            </div>
          </CardContent>
        </Card>
      )}

      {filterTarget && (
        <div className="flex items-center gap-2">
          <Badge variant="secondary" className="text-xs">
            当前筛选: {filterTarget.alias || filterTarget.hostName}
          </Badge>
        </div>
      )}

      {loading ? (
        <Card>
          <CardContent className="flex items-center justify-center py-12">
            <RefreshCwIcon className="h-8 w-8 animate-spin text-muted-foreground" />
          </CardContent>
        </Card>
      ) : filteredHistory.length === 0 ? (
        <Card>
          <CardContent className="flex flex-col items-center justify-center py-12 text-center">
            <ClockIcon className="h-12 w-12 text-muted-foreground/50 mb-4" />
            <p className="text-muted-foreground">
              {filterTargetId ? '该主播暂无历史记录' : '暂无监控历史记录'}
            </p>
          </CardContent>
        </Card>
      ) : (
        <div className="space-y-3">
          {filteredHistory.map(record => (
            <Card key={record.id} className="cursor-pointer hover:bg-muted/50 transition-colors" onClick={() => navigate(`/monitor/history/${record.id}`)}>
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
                    {record.tradeStats && (
                      <Badge variant="outline" className="text-xs text-blue-600">含交易数据</Badge>
                    )}
                    {record.trafficStats && (
                      <Badge variant="outline" className="text-xs text-orange-600">含流量数据</Badge>
                    )}
                  </div>
                  <div className="flex items-center gap-2">
                    <span className="text-xs text-muted-foreground">{formatDate(record.startTime)}</span>
                    <ChevronRightIcon className="h-4 w-4 text-muted-foreground" />
                  </div>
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
                  {record.tradeStats && (
                    <>
                      <span>订单: {record.tradeStats.totalOrders}</span>
                      <span>GMV: ¥{record.tradeStats.paidGMV.toFixed(2)}</span>
                    </>
                  )}
                  {record.trafficStats && (
                    <span>观看: {record.trafficStats.totalPV.toLocaleString()}</span>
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
