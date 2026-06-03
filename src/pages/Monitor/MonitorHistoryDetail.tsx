import { ArrowLeftIcon, DownloadIcon, FileSpreadsheetIcon, SparklesIcon } from 'lucide-react'
import React, { useEffect, useState } from 'react'
import { useNavigate, useParams } from 'react-router'
import { Title } from '@/components/common/Title'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { useMonitorEvents, useMonitorStore } from '@/hooks/useMonitor'
import { IPC_CHANNELS } from 'shared/ipcChannels'

const platformLabels: Record<MonitorPlatform, string> = {
  douyin: '抖音', buyin: '巨量百应', kuaishou: '快手', wxchannel: '视频号', taobao: '淘宝',
  bilibili: 'B站', huya: '虎牙', douyu: '斗鱼', xiaohongshu: '小红书',
}

function formatNumber(n: number): string {
  return n.toLocaleString()
}

function formatCurrency(n: number): string {
  return `¥${n.toFixed(2)}`
}

function formatDate(ts: number): string {
  return new Date(ts).toLocaleString()
}

function formatDuration(ms?: number): string {
  if (!ms) return '未知'
  const seconds = Math.floor(ms / 1000)
  const h = Math.floor(seconds / 3600)
  const m = Math.floor((seconds % 3600) / 60)
  const s = seconds % 60
  if (h > 0) return `${h}小时${m}分钟`
  if (m > 0) return `${m}分钟${s}秒`
  return `${s}秒`
}

export default function MonitorHistoryDetailPage() {
  const navigate = useNavigate()
  const { historyId } = useParams<{ historyId: string }>()
  const history = useMonitorStore(s => s.history)
  const { loadHistory } = useMonitorEvents()
  const [loading, setLoading] = useState(false)
  const [exporting, setExporting] = useState(false)

  const record = history.find(r => r.id === historyId)

  const handleExportExcel = async () => {
    if (!record || exporting) return
    setExporting(true)
    try {
      const result = await window.ipcRenderer.invoke(IPC_CHANNELS.tasks.monitor.exportExcel, { historyId: record.id })
      if (result.success) {
        // 导出成功
      } else if (result.error !== '用户取消') {
        alert(`导出失败: ${result.error}`)
      }
    } catch (err: any) {
      alert(`导出失败: ${err.message}`)
    } finally {
      setExporting(false)
    }
  }

  useEffect(() => {
    setLoading(true)
    loadHistory().finally(() => setLoading(false))
  }, [historyId])

  if (loading) {
    return (
      <div className="container py-8 space-y-6">
        <Card>
          <CardContent className="flex items-center justify-center py-12">
            <div className="animate-spin w-8 h-8 border-2 border-muted-foreground/30 border-t-muted-foreground rounded-full" />
          </CardContent>
        </Card>
      </div>
    )
  }

  if (!record) {
    return (
      <div className="container py-8 space-y-6">
        <div className="flex items-center gap-4">
          <Button variant="ghost" size="icon" onClick={() => navigate('/monitor/history')}>
            <ArrowLeftIcon className="h-5 w-5" />
          </Button>
          <Title title="记录不存在" description="找不到指定的历史记录" />
        </div>
      </div>
    )
  }

  const handleExportOrders = () => {
    if (!record.tradeStats || !record.tradeStats.orders.length) return

    const csvContent = [
      ['订单ID', '买家昵称', '订单状态', '商品ID', '商品名称', '下单时间'].join(','),
      ...record.tradeStats.orders.map(order => [
        order.msg_id.split('#')[0],
        order.nick_name,
        order.order_status,
        order.product_id,
        `"${order.product_title.replace(/"/g, '""')}"`,
        new Date(order.order_ts * 1000).toLocaleString(),
      ].join(',')),
    ].join('\n')

    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' })
    const url = URL.createObjectURL(blob)
    const link = document.createElement('a')
    link.href = url
    link.download = `${record.hostName}_${record.startTime}_orders.csv`
    document.body.appendChild(link)
    link.click()
    document.body.removeChild(link)
    URL.revokeObjectURL(url)
  }

  const handleExportProductStats = () => {
    if (!record.tradeStats || !record.tradeStats.productStats.length) return

    const csvContent = [
      ['商品ID', '商品名称', '单价', '销量', '销售额', '已付款销量', '已付款销售额'].join(','),
      ...record.tradeStats.productStats.map(stat => [
        stat.productId,
        `"${stat.productTitle.replace(/"/g, '""')}"`,
        stat.price,
        stat.quantity,
        stat.amount.toFixed(2),
        stat.paidQuantity,
        stat.paidAmount.toFixed(2),
      ].join(',')),
    ].join('\n')

    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' })
    const url = URL.createObjectURL(blob)
    const link = document.createElement('a')
    link.href = url
    link.download = `${record.hostName}_${record.startTime}_products.csv`
    document.body.appendChild(link)
    link.click()
    document.body.removeChild(link)
    URL.revokeObjectURL(url)
  }

  return (
    <div className="container py-8 space-y-6">
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-4">
          <Button variant="ghost" size="icon" onClick={() => navigate(-1)}>
            <ArrowLeftIcon className="h-5 w-5" />
          </Button>
          <Title
            title={`直播详情 - ${record.hostName}`}
            description={`${platformLabels[record.platform]} · ${formatDate(record.startTime)}`}
          />
        </div>
        <div className="flex items-center gap-2">
          <Button variant="outline" size="sm" onClick={handleExportExcel} disabled={exporting}>
            <FileSpreadsheetIcon className="mr-2 h-4 w-4" />
            {exporting ? '导出中...' : '导出报表'}
          </Button>
          <Button variant="outline" size="sm" onClick={() => navigate(`/monitor/history/${record.id}/review`)}>
            <SparklesIcon className="mr-2 h-4 w-4" />
            AI 回顾
          </Button>
        </div>
      </div>

      <Card>
        <CardHeader className="pb-2">
          <CardTitle className="text-sm font-medium">基本信息</CardTitle>
        </CardHeader>
        <CardContent>
          <div className="grid grid-cols-2 md:grid-cols-4 gap-4 text-sm">
            <div>
              <div className="text-muted-foreground text-xs">主播</div>
              <div className="font-medium">{record.hostName}</div>
            </div>
            <div>
              <div className="text-muted-foreground text-xs">平台</div>
              <div className="font-medium">{platformLabels[record.platform]}</div>
            </div>
            <div>
              <div className="text-muted-foreground text-xs">开播时间</div>
              <div className="font-medium">{formatDate(record.startTime)}</div>
            </div>
            <div>
              <div className="text-muted-foreground text-xs">下播时间</div>
              <div className="font-medium">{record.endTime ? formatDate(record.endTime) : '-'}</div>
            </div>
            <div>
              <div className="text-muted-foreground text-xs">直播时长</div>
              <div className="font-medium">{formatDuration(record.duration)}</div>
            </div>
            {record.recordingFile && (
              <div>
                <div className="text-muted-foreground text-xs">录制</div>
                <div className="font-medium text-green-600">已录制</div>
              </div>
            )}
          </div>
        </CardContent>
      </Card>

      {record.trafficStats && (
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-sm font-medium">流量来源</CardTitle>
          </CardHeader>
          <CardContent>
            <div className="grid grid-cols-2 md:grid-cols-5 gap-4 mb-4">
              <div className="p-3 bg-muted/30 rounded-lg text-center">
                <div className="text-muted-foreground text-xs">累计观看</div>
                <div className="text-xl font-bold">{formatNumber(record.trafficStats.totalPV)}</div>
              </div>
              <div className="p-3 bg-blue-500/5 rounded-lg text-center">
                <div className="text-muted-foreground text-xs">推荐 FEED</div>
                <div className="text-lg font-bold text-blue-600">{record.trafficStats.feedRatio}%</div>
              </div>
              <div className="p-3 bg-purple-500/5 rounded-lg text-center">
                <div className="text-muted-foreground text-xs">直播广场</div>
                <div className="text-lg font-bold text-purple-600">{record.trafficStats.squareRatio}%</div>
              </div>
              <div className="p-3 bg-orange-500/5 rounded-lg text-center">
                <div className="text-muted-foreground text-xs">搜索</div>
                <div className="text-lg font-bold text-orange-600">{record.trafficStats.searchRatio}%</div>
              </div>
              <div className="p-3 bg-green-500/5 rounded-lg text-center">
                <div className="text-muted-foreground text-xs">短视频</div>
                <div className="text-lg font-bold text-green-600">{record.trafficStats.videoRatio}%</div>
              </div>
            </div>
            <div className="space-y-2">
              {[
                { label: '直播推荐 FEED', pv: record.trafficStats.feedPV, ratio: record.trafficStats.feedRatio, color: 'bg-blue-500' },
                { label: '直播广场', pv: record.trafficStats.squarePV, ratio: record.trafficStats.squareRatio, color: 'bg-purple-500' },
                { label: '搜索', pv: record.trafficStats.searchPV, ratio: record.trafficStats.searchRatio, color: 'bg-orange-500' },
                { label: '短视频引流', pv: record.trafficStats.videoPV, ratio: record.trafficStats.videoRatio, color: 'bg-green-500' },
                { label: '其他流量', pv: record.trafficStats.otherPV, ratio: record.trafficStats.otherRatio, color: 'bg-gray-400' },
              ].map(item => (
                <div key={item.label} className="flex items-center gap-3 text-sm">
                  <span className="w-24 text-muted-foreground text-xs text-right">{item.label}</span>
                  <div className="flex-1 h-5 bg-muted rounded-full overflow-hidden">
                    <div
                      className={`h-full ${item.color} rounded-full transition-all`}
                      style={{ width: `${Math.max(item.ratio, 0.5)}%` }}
                    />
                  </div>
                  <span className="w-16 text-xs font-medium text-right">{item.ratio}%</span>
                  <span className="w-20 text-xs text-muted-foreground text-right">{formatNumber(item.pv)}</span>
                </div>
              ))}
            </div>
          </CardContent>
        </Card>
      )}

      {record.conversionStats && (
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-sm font-medium">转化价值</CardTitle>
          </CardHeader>
          <CardContent>
            <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
              <div className="p-4 bg-muted/30 rounded-lg">
                <div className="text-muted-foreground text-xs mb-1">UV 价值</div>
                <div className="text-2xl font-bold">{record.conversionStats.uvValue.toFixed(2)}</div>
              </div>
              <div className="p-4 bg-muted/30 rounded-lg">
                <div className="text-muted-foreground text-xs mb-1">客单价</div>
                <div className="text-2xl font-bold">{formatCurrency(record.conversionStats.avgOrderPrice)}</div>
              </div>
              <div className="p-4 bg-muted/30 rounded-lg">
                <div className="text-muted-foreground text-xs mb-1">粉丝成交占比</div>
                <div className="text-2xl font-bold">{record.conversionStats.fanGMVRatio}%</div>
              </div>
              <div className="p-4 bg-muted/30 rounded-lg">
                <div className="text-muted-foreground text-xs mb-1">购买粉丝数</div>
                <div className="text-2xl font-bold">{formatNumber(record.conversionStats.fanBuyerCount)}</div>
              </div>
            </div>
          </CardContent>
        </Card>
      )}

      {record.tradeStats && (
        <>
          <Card>
            <CardHeader className="pb-2">
              <div className="flex items-center justify-between">
                <CardTitle className="text-sm font-medium">交易汇总</CardTitle>
              </div>
            </CardHeader>
            <CardContent>
              <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
                <div className="p-4 bg-muted/30 rounded-lg">
                  <div className="text-muted-foreground text-xs mb-1">总订单数</div>
                  <div className="text-2xl font-bold">{formatNumber(record.tradeStats.totalOrders)}</div>
                </div>
                <div className="p-4 bg-muted/30 rounded-lg">
                  <div className="text-muted-foreground text-xs mb-1">已付款订单</div>
                  <div className="text-2xl font-bold">{formatNumber(record.tradeStats.paidOrders)}</div>
                </div>
                <div className="p-4 bg-muted/30 rounded-lg">
                  <div className="text-muted-foreground text-xs mb-1">总GMV</div>
                  <div className="text-2xl font-bold">{formatCurrency(record.tradeStats.totalGMV)}</div>
                </div>
                <div className="p-4 bg-green-500/5 rounded-lg">
                  <div className="text-muted-foreground text-xs mb-1">已付款GMV</div>
                  <div className="text-2xl font-bold text-green-600">{formatCurrency(record.tradeStats.paidGMV)}</div>
                </div>
              </div>
            </CardContent>
          </Card>

          <Card>
            <CardHeader className="pb-2">
              <div className="flex items-center justify-between">
                <CardTitle className="text-sm font-medium">商品销售统计</CardTitle>
                {record.tradeStats.productStats.length > 0 && (
                  <Button variant="outline" size="sm" onClick={handleExportProductStats}>
                    <DownloadIcon className="mr-1.5 h-4 w-4" />
                    导出CSV
                  </Button>
                )}
              </div>
            </CardHeader>
            <CardContent>
              {record.tradeStats.productStats.length === 0 ? (
                <div className="text-center py-8 text-muted-foreground">
                  暂无商品销售数据
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <Table>
                    <TableHeader>
                      <TableRow>
                        <TableHead className="text-xs">商品名称</TableHead>
                        <TableHead className="text-xs text-right">总销量</TableHead>
                        <TableHead className="text-xs text-right">已付款销量</TableHead>
                        <TableHead className="text-xs text-right">销售额</TableHead>
                        <TableHead className="text-xs text-right">已付款销售额</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {record.tradeStats.productStats
                        .sort((a, b) => b.paidQuantity - a.paidQuantity)
                        .map(stat => (
                          <TableRow key={stat.productId}>
                            <TableCell className="text-xs font-medium max-w-[300px] truncate">
                              {stat.productTitle}
                            </TableCell>
                            <TableCell className="text-xs text-right">{stat.quantity}</TableCell>
                            <TableCell className="text-xs text-right">{stat.paidQuantity}</TableCell>
                            <TableCell className="text-xs text-right">{formatCurrency(stat.amount)}</TableCell>
                            <TableCell className="text-xs text-right text-green-600 font-medium">
                              {formatCurrency(stat.paidAmount)}
                            </TableCell>
                          </TableRow>
                        ))}
                    </TableBody>
                  </Table>
                </div>
              )}
            </CardContent>
          </Card>

          <Card>
            <CardHeader className="pb-2">
              <div className="flex items-center justify-between">
                <CardTitle className="text-sm font-medium">订单明细</CardTitle>
                {record.tradeStats.orders.length > 0 && (
                  <Button variant="outline" size="sm" onClick={handleExportOrders}>
                    <DownloadIcon className="mr-1.5 h-4 w-4" />
                    导出CSV
                  </Button>
                )}
              </div>
            </CardHeader>
            <CardContent>
              {record.tradeStats.orders.length === 0 ? (
                <div className="text-center py-8 text-muted-foreground">
                  暂无订单数据
                </div>
              ) : (
                <div className="overflow-x-auto max-h-[500px] overflow-y-auto">
                  <Table>
                    <TableHeader>
                      <TableRow>
                        <TableHead className="text-xs">买家</TableHead>
                        <TableHead className="text-xs">商品名称</TableHead>
                        <TableHead className="text-xs">状态</TableHead>
                        <TableHead className="text-xs">下单时间</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {record.tradeStats.orders
                        .sort((a, b) => b.order_ts - a.order_ts)
                        .map(order => (
                          <TableRow key={`${order.msg_id}_${order.order_ts}`}>
                            <TableCell className="text-xs">{order.nick_name}</TableCell>
                            <TableCell className="text-xs font-medium max-w-[250px] truncate">
                              {order.product_title}
                            </TableCell>
                            <TableCell className="text-xs">
                              <Badge
                                variant={order.order_status === '已付款' ? 'default' : 'outline'}
                                className={order.order_status === '已付款' ? 'bg-green-600 text-white' : ''}
                              >
                                {order.order_status}
                              </Badge>
                            </TableCell>
                            <TableCell className="text-xs text-muted-foreground">
                              {new Date(order.order_ts * 1000).toLocaleTimeString()}
                            </TableCell>
                          </TableRow>
                        ))}
                    </TableBody>
                  </Table>
                </div>
              )}
            </CardContent>
          </Card>
        </>
      )}

      {!record.tradeStats && !record.trafficStats && !record.conversionStats && (
        <Card>
          <CardContent className="py-12 text-center text-muted-foreground">
            本场直播暂无经营数据
            {(record.platform === 'douyin' || record.platform === 'buyin') && (
               <>
                 <p className="text-xs mt-2">
                   经营数据（流量来源、转化价值、订单）需要通过电商罗盘采集，需要满足以下条件：
                 </p>
                 <ul className="text-xs mt-2 text-left max-w-md mx-auto space-y-1">
                   <li>① 账号需已开通抖音小店并登录抖店/百应中控台</li>
                   <li>② 已开启自动回复中的「电商罗盘」监听</li>
                   <li>③ 直播期间有订单产生</li>
                 </ul>
               </>
             )}
          </CardContent>
        </Card>
      )}
    </div>
  )
}
