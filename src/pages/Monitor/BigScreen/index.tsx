import { useEffect, useMemo, useRef, useState } from 'react'
import { useNavigate, useParams } from 'react-router'
import {
  ArrowLeftIcon,
  Maximize2Icon,
  Minimize2Icon,
  TvIcon,
  CircleDotIcon,
} from 'lucide-react'
import { IPC_CHANNELS } from 'shared/ipcChannels'
import { useIpcListener } from '@/hooks/useIpc'
import { useMonitorStore } from '@/hooks/useMonitor'
import TrendDualLineChart from './TrendDualLineChart'
import TrafficPieChart from './TrafficPieChart'
import ProductRanking from './ProductRanking'

// ---------- 工具 ----------
function formatNumber(n: number | undefined | null): string {
  if (n == null || n === 0) return '-'
  if (n >= 100000000) return (n / 100000000).toFixed(1) + '亿'
  if (n >= 10000) return (n / 10000).toFixed(1) + '万'
  return n.toLocaleString()
}
function formatCurrency(n: number | undefined | null): string {
  if (n == null || n === 0) return '¥-'
  if (n >= 100000000) return `¥${(n / 100000000).toFixed(1)}亿`
  if (n >= 10000) return `¥${(n / 10000).toFixed(1)}万`
  return `¥${n.toLocaleString(undefined, { maximumFractionDigits: 0 })}`
}
function formatPercent(n: number | undefined | null): string {
  if (n == null || n === 0) return '-'
  return `${n.toFixed(1)}%`
}
function formatDuration(seconds: number | undefined | null): string {
  if (!seconds || seconds <= 0) return '-'
  const m = Math.floor(seconds / 60)
  const s = Math.floor(seconds % 60)
  return `${m}'${s.toString().padStart(2, '0')}"`
}
function formatLiveDuration(seconds: number): string {
  if (seconds <= 0) return '-'
  const h = Math.floor(seconds / 3600)
  const m = Math.floor((seconds % 3600) / 60)
  return h > 0 ? `${h}时${m}分` : `${m}分`
}

type TabKey = 'trend' | 'traffic' | 'paid'
type TimeRange = '1h' | '2h' | '4h' | '8h'
type MetricKey = 'payAmt' | 'payCnt' | 'online' | 'viewUv' | 'gpm' | 'cost'

const METRIC_CONFIG: Record<MetricKey, { label: string; color: string; field: string }> = {
  payAmt:  { label: '成交金额',   color: '#3b82f6', field: 'payAmt' },
  payCnt:  { label: '成交单数',   color: '#22c55e', field: 'payCnt' },
  online:  { label: '在线人数',   color: '#8b5cf6', field: 'online' },
  viewUv:  { label: '观看人数',   color: '#06b6d4', field: 'viewUv' },
  gpm:     { label: 'GPM',         color: '#f59e0b', field: 'gpm' },
  cost:    { label: '投放消耗',   color: '#ef4444', field: 'cost' },
}

export default function BigScreenPage() {
  const { targetId } = useParams<{ targetId: string }>()
  const navigate = useNavigate()
  const targets = useMonitorStore(s => s.targets)
  const statuses = useMonitorStore(s => s.statuses)

  const [roomData, setRoomData] = useState<LiveRoomData | null>(null)
  const [isFullscreen, setIsFullscreen] = useState(false)
  const [activeTab, setActiveTab] = useState<TabKey>('trend')
  const [timeRange, setTimeRange] = useState<TimeRange>('2h')
  const [selectedMetrics, setSelectedMetrics] = useState<MetricKey[]>(['payAmt', 'cost'])
  const [now, setNow] = useState(new Date())

  // 罗盘实时数据
  const [trafficStats, setTrafficStats] = useState<LiveTrafficStats | null>(null)
  const [conversionStats, setConversionStats] = useState<LiveConversionStats | null>(null)
  const [paidTrafficStats, setPaidTrafficStats] = useState<LivePaidTrafficStats | null>(null)
  const [products, setProducts] = useState<ProductSaleStat[]>([])
  const [snapshots, setSnapshots] = useState<any[]>([])

  // 实时互动 (来自 WS)
  const [wsMessages, setWsMessages] = useState<WSRealtimeMessage[]>([])

  const target = targets.find(t => t.id === targetId)
  const status = targetId ? statuses[targetId] : null

  useEffect(() => {
    const timer = setInterval(() => setNow(new Date()), 1000)
    return () => clearInterval(timer)
  }, [])

  // 监听罗盘实时数据
  useIpcListener(IPC_CHANNELS.tasks.monitor.compassRealtimeData, (evt: unknown) => {
    const data = evt as any
    if (data?.trafficStats) setTrafficStats(data.trafficStats)
    if (data?.conversionStats) setConversionStats(data.conversionStats)
    if (data?.paidTrafficStats) setPaidTrafficStats(data.paidTrafficStats)
    if (data?.tradeStats?.productStats) setProducts(data.tradeStats.productStats)
  })

  // 监听实时互动 (WebSocket)
  useEffect(() => {
    const currentRoomId = (roomData as any)?.roomId
    const remove = window.ipcRenderer.on(IPC_CHANNELS.tasks.monitor.wsEvent, (evt: unknown) => {
      const e = evt as WSRealtimeEvent
      if (!e?.targetId) return
      // 同 room 才收
      if (currentRoomId && e.targetId !== currentRoomId) return
      setWsMessages(prev => [...prev, ...(e.messages || [])].slice(-200))
    })
    return () => { remove() }
  }, [roomData])

  // 房间基本信息
  const fetchRoomData = async () => {
    try {
      const dataList: LiveRoomData[] = await window.ipcRenderer.invoke(IPC_CHANNELS.tasks.monitor.getRoomData)
      const found = dataList.find(d => d.targetId === targetId)
      if (found) setRoomData(found)
    } catch {}
  }

  // 历史快照 (用于趋势图)
  const fetchSnapshots = async () => {
    if (!targetId) return
    try {
      const rows = await window.ipcRenderer.invoke(IPC_CHANNELS.snapshot.getSnapshotsByTarget, targetId, 500)
      if (Array.isArray(rows) && rows.length > 0) {
        setSnapshots(rows.map((r: any) => ({
          timestamp: r.timestamp,
          time: new Date(r.timestamp).toLocaleTimeString('zh-CN', { hour: '2-digit', minute: '2-digit' }),
          payAmt: r.payAmt || 0,
          payCnt: r.payCnt || 0,
          online: r.onlineCount || 0,
          viewUv: r.viewUv || 0,
          gpm: r.gpm || 0,
          cost: r.paidCost || 0,
        })))
      }
    } catch {}
  }

  useEffect(() => {
    fetchRoomData()
    fetchSnapshots()
    const t1 = setInterval(fetchRoomData, 30000)
    const t2 = setInterval(fetchSnapshots, 30000)
    return () => { clearInterval(t1); clearInterval(t2) }
  }, [targetId])

  // 全屏切换
  const toggleFullscreen = async () => {
    if (!document.fullscreenElement) {
      await document.documentElement.requestFullscreen()
      setIsFullscreen(true)
    } else {
      await document.exitFullscreen()
      setIsFullscreen(false)
    }
  }
  useEffect(() => {
    const handler = () => setIsFullscreen(!!document.fullscreenElement)
    document.addEventListener('fullscreenchange', handler)
    return () => document.removeEventListener('fullscreenchange', handler)
  }, [])

  // 基本信息
  const hostName = roomData?.hostName || target?.alias || target?.hostName || '直播间'
  const platform = roomData?.platform || target?.platform || 'douyin'
  const platformLabel: Record<string, string> = {
    douyin: '抖音', buyin: '巨量百应', kuaishou: '快手', wxchannel: '视频号',
    taobao: '淘宝', bilibili: 'B站', huya: '虎牙', douyu: '斗鱼', xiaohongshu: '小红书',
  }
  const startTime = roomData?.startTime || (status?.data as any)?.startTime
  const isLive = status?.type === 'live_start' && status.data?.isLiving
  const liveDuration = startTime ? Math.floor((Date.now() - startTime) / 1000) : 0
  const onlineCount = conversionStats?.onlineUserCnt ?? roomData?.onlineCount ?? roomData?.viewerCount ?? 0

  // 时间范围筛选
  const chartData = useMemo(() => {
    if (snapshots.length === 0) return []
    const hours = { '1h': 1, '2h': 2, '4h': 4, '8h': 8 }[timeRange]
    const cutoff = Date.now() - hours * 3600 * 1000
    return snapshots.filter(s => s.timestamp >= cutoff)
  }, [snapshots, timeRange])

  // 流量来源 (饼图)
  const trafficPieData = useMemo(() => {
    if (!trafficStats) return []
    return [
      { name: '直播推荐', value: trafficStats.feedRatio, pv: trafficStats.feedPV },
      { name: '关注/广场', value: trafficStats.squareRatio, pv: trafficStats.squarePV },
      { name: '搜索', value: trafficStats.searchRatio, pv: trafficStats.searchPV },
      { name: '短视频引流', value: trafficStats.videoRatio, pv: trafficStats.videoPV },
      { name: '其他', value: trafficStats.otherRatio, pv: trafficStats.otherPV },
    ].filter(d => d.value > 0)
  }, [trafficStats])

  // 切换指标 (最多 2 个，双 Y 轴)
  const toggleMetric = (key: MetricKey) => {
    setSelectedMetrics(prev => {
      if (prev.includes(key)) return prev.filter(k => k !== key)
      return [...prev, key].slice(-2)
    })
  }

  const hasAnyData = !!conversionStats || !!trafficStats || !!paidTrafficStats

  return (
    <div className="h-screen w-screen bg-[#0a0e1a] text-white overflow-hidden flex flex-col select-none">
      {/* ===== 顶部导航 ===== */}
      <header className="flex items-center justify-between px-4 py-1.5 bg-[#0d1322] border-b border-white/5 shrink-0">
        <div className="flex items-center gap-2.5">
          <button onClick={() => navigate(-1)} className="p-1 rounded hover:bg-white/10 text-white/50 hover:text-white">
            <ArrowLeftIcon className="h-3.5 w-3.5" />
          </button>
          <div className="flex items-center gap-1.5">
            <span className="text-sm">📊</span>
            <h1 className="text-sm font-semibold tracking-wide">灵犀直播大屏</h1>
          </div>
          <span className="text-white/20">|</span>
          <div className="flex items-center gap-1.5">
            <span className="text-xs text-white/70 font-medium">{hostName}</span>
            <span className="px-1.5 py-0.5 rounded bg-white/5 text-[10px] text-white/50">{platformLabel[platform]}</span>
            {isLive ? (
              <span className="flex items-center gap-1 px-1.5 py-0.5 rounded bg-green-500/15 text-green-400 text-[10px]">
                <CircleDotIcon className="h-2.5 w-2.5 animate-pulse" />
                直播中
              </span>
            ) : (
              <span className="px-1.5 py-0.5 rounded bg-white/5 text-white/40 text-[10px]">未开播</span>
            )}
          </div>
        </div>
        <div className="flex items-center gap-4 text-[11px] text-white/50">
          {startTime && (
            <span className="tabular-nums">
              开播 {new Date(startTime).toLocaleTimeString('zh-CN', { hour: '2-digit', minute: '2-digit' })}
              · 已播 <span className="text-white/80 font-medium">{formatLiveDuration(liveDuration)}</span>
            </span>
          )}
          <span className="tabular-nums">{now.toLocaleString('zh-CN', { month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit' })}</span>
          <button onClick={toggleFullscreen} className="p-1 rounded hover:bg-white/10 text-white/40 hover:text-white">
            {isFullscreen ? <Minimize2Icon className="h-3.5 w-3.5" /> : <Maximize2Icon className="h-3.5 w-3.5" />}
          </button>
        </div>
      </header>

      {/* ===== 主体 ===== */}
      <div className="flex-1 flex gap-2 p-2 min-h-0 min-w-0 overflow-hidden">
        {/* ---- 中部主区 ---- */}
        <div className="flex-1 flex flex-col gap-2 min-w-0 min-h-0">
          {/* 顶部 KPI 卡片 — 2行5列均匀展示 */}
          <section className="grid grid-cols-5 grid-rows-2 gap-1.5 shrink-0">
            {[
              { label: '成交金额', value: formatCurrency(conversionStats?.payAmt), color: 'text-blue-400', highlight: true },
              { label: '成交订单数', value: formatNumber(conversionStats?.payCnt), color: 'text-emerald-400' },
              { label: '成交人数', value: formatNumber(conversionStats?.payUcnt), color: 'text-cyan-400' },
              { label: '客单价', value: conversionStats?.avgOrderPrice ? `¥${conversionStats.avgOrderPrice.toFixed(0)}` : '-', color: 'text-amber-400' },
              { label: 'GPM', value: conversionStats?.gpm ? `¥${conversionStats.gpm.toFixed(0)}` : '-', color: 'text-yellow-400' },
              { label: '在线人数', value: formatNumber(onlineCount), color: 'text-purple-400' },
              { label: '观看UV', value: formatNumber(conversionStats?.viewUv), color: 'text-pink-400' },
              { label: '人均时长', value: formatDuration(conversionStats?.perCapitaViewingTime), color: 'text-indigo-400' },
              { label: '观看率', value: formatPercent(conversionStats?.viewingRate), color: 'text-teal-400' },
              { label: '转化率', value: formatPercent(conversionStats?.orderConversionRate), color: 'text-orange-400' },
            ].map(m => (
              <div
                key={m.label}
                className={`rounded border px-2.5 py-1.5 min-w-0 ${
                  m.highlight
                    ? 'bg-gradient-to-br from-blue-600/25 to-blue-900/25 border-blue-500/30'
                    : 'bg-[#111827] border-white/10'
                }`}
              >
                <div className="text-[10px] text-white/40 truncate leading-tight">{m.label}</div>
                <div className={`font-bold tabular-nums leading-tight truncate ${m.color} ${m.highlight ? 'text-lg' : 'text-base'}`}>
                  {m.value}
                </div>
              </div>
            ))}
          </section>

          {/* Tab + 内容 */}
          <div className="flex-1 rounded-lg bg-[#111827] border border-white/10 flex flex-col min-h-0 min-w-0">
            {/* Tab 头 */}
            <div className="flex items-center px-3 pt-2 pb-1.5 border-b border-white/5 shrink-0 gap-4">
              <div className="flex items-center gap-4">
                {([
                  { key: 'trend' as TabKey, label: '综合趋势' },
                  { key: 'traffic' as TabKey, label: '流量分析' },
                  { key: 'paid' as TabKey, label: '投放数据' },
                ]).map(t => (
                  <button
                    key={t.key}
                    onClick={() => setActiveTab(t.key)}
                    className={`text-xs font-medium pb-1.5 -mb-[7px] border-b-2 transition-colors ${
                      activeTab === t.key
                        ? 'text-white border-blue-400'
                        : 'text-white/40 border-transparent hover:text-white/70'
                    }`}
                  >
                    {t.label}
                  </button>
                ))}
              </div>
              {activeTab === 'trend' && (
                <div className="flex items-center gap-0.5">
                  {(['1h', '2h', '4h', '8h'] as TimeRange[]).map(r => (
                    <button
                      key={r}
                      onClick={() => setTimeRange(r)}
                      className={`px-2 py-0.5 rounded text-[10px] transition-colors ${
                        timeRange === r ? 'bg-white/10 text-white' : 'text-white/40 hover:text-white/70'
                      }`}
                    >
                      近{ { '1h':'1', '2h':'2', '4h':'4', '8h':'8' }[r] }小时
                    </button>
                  ))}
                </div>
              )}
            </div>

            {/* Tab 内容 */}
            <div className="flex-1 p-3 min-h-0 min-w-0 flex flex-col">
              {/* ----- 综合趋势 ----- */}
              {activeTab === 'trend' && (
                <>
                  <div className="flex items-center gap-1.5 mb-2 flex-wrap shrink-0">
                    <span className="text-[9px] text-white/40 mr-1">指标(最多2项)</span>
                    {(Object.keys(METRIC_CONFIG) as MetricKey[]).map(k => {
                      const cfg = METRIC_CONFIG[k]
                      const active = selectedMetrics.includes(k)
                      return (
                        <button
                          key={k}
                          onClick={() => toggleMetric(k)}
                          className={`px-2 py-0.5 rounded-full text-[10px] flex items-center gap-1 transition-all ${
                            active ? 'bg-white/10 text-white' : 'bg-white/5 text-white/40 hover:text-white/70'
                          }`}
                        >
                          <span className="w-1.5 h-1.5 rounded-full" style={{ background: active ? cfg.color : 'rgba(255,255,255,0.3)' }} />
                          {cfg.label}
                        </button>
                      )
                    })}
                  </div>
                  <div className="flex-1 min-h-0">
                    {chartData.length === 0 ? (
                      <EmptyState text="暂无趋势数据，请等待数据采集..." />
                    ) : (
                      <TrendDualLineChart
                        data={chartData}
                        metrics={selectedMetrics.map(k => ({
                          key: METRIC_CONFIG[k].field,
                          label: METRIC_CONFIG[k].label,
                          color: METRIC_CONFIG[k].color,
                        }))}
                      />
                    )}
                  </div>
                </>
              )}

              {/* ----- 流量分析 ----- */}
              {activeTab === 'traffic' && (
                <div className="grid grid-cols-[1fr_1.2fr] gap-6 flex-1 min-h-0">
                  <div className="flex flex-col min-h-0">
                    <h3 className="text-xs font-medium text-white/60 mb-2">流量来源分布</h3>
                    <div className="flex-1 min-h-0">
                      {trafficPieData.length === 0 ? (
                        <EmptyState text="暂无流量数据" />
                      ) : (
                        <TrafficPieChart data={trafficPieData} />
                      )}
                    </div>
                  </div>
                  <div className="flex flex-col min-h-0">
                    <h3 className="text-xs font-medium text-white/60 mb-2">各渠道明细</h3>
                    {!trafficStats ? (
                      <EmptyState text="暂无流量数据" />
                    ) : (
                      <div className="space-y-2.5">
                        {[
                          { label: '直播推荐', ratio: trafficStats.feedRatio, pv: trafficStats.feedPV, color: '#3b82f6' },
                          { label: '关注/广场', ratio: trafficStats.squareRatio, pv: trafficStats.squarePV, color: '#8b5cf6' },
                          { label: '搜索', ratio: trafficStats.searchRatio, pv: trafficStats.searchPV, color: '#f97316' },
                          { label: '短视频引流', ratio: trafficStats.videoRatio, pv: trafficStats.videoPV, color: '#22c55e' },
                          { label: '其他', ratio: trafficStats.otherRatio, pv: trafficStats.otherPV, color: '#6b7280' },
                        ].map(item => (
                          <div key={item.label} className="flex items-center gap-3 text-xs">
                            <span className="w-20 text-white/70">{item.label}</span>
                            <div className="flex-1 h-4 bg-white/5 rounded-full overflow-hidden">
                              <div
                                className="h-full rounded-full transition-all duration-500"
                                style={{ width: `${Math.max(item.ratio, 0.3)}%`, background: item.color }}
                              />
                            </div>
                            <span className="w-14 text-right tabular-nums font-medium">{item.ratio.toFixed(1)}%</span>
                            <span className="w-16 text-right text-white/40 tabular-nums">{item.pv > 0 ? formatNumber(item.pv) : '-'}</span>
                          </div>
                        ))}
                        {trafficStats.totalPV > 0 && (
                          <div className="flex items-center gap-3 text-xs pt-2 border-t border-white/5">
                            <span className="w-20 text-white/40">累计观看</span>
                            <div className="flex-1" />
                            <span className="font-bold tabular-nums text-base text-blue-400">{formatNumber(trafficStats.totalPV)}</span>
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                </div>
              )}

              {/* ----- 投放数据 ----- */}
              {activeTab === 'paid' && (
                <>
                  {!paidTrafficStats || paidTrafficStats.cost === 0 ? (
                    <EmptyState text="本场直播暂无投放，或投放数据尚未采集到" />
                  ) : (
                    <div className="grid grid-cols-3 gap-2">
                      {[
                        { label: '投放消耗',    value: `¥${paidTrafficStats.cost.toFixed(0)}`, color: 'text-amber-400' },
                        { label: '付费占比',    value: `${paidTrafficStats.paidRatio.toFixed(1)}%`, color: 'text-blue-400' },
                        { label: '付费展示PV',  value: formatNumber(paidTrafficStats.paidPV), color: 'text-purple-400' },
                        { label: '直接GMV',     value: paidTrafficStats.directGMV > 0 ? `¥${formatNumber(paidTrafficStats.directGMV)}` : '-', color: 'text-emerald-400' },
                        { label: '直接ROI',     value: paidTrafficStats.directROI > 0 ? paidTrafficStats.directROI.toFixed(2) : '-', color: 'text-green-400' },
                        { label: '整体ROI',     value: paidTrafficStats.overallROI > 0 ? paidTrafficStats.overallROI.toFixed(2) : '-', color: 'text-cyan-400' },
                      ].map(m => (
                        <div key={m.label} className="rounded-md bg-white/5 border border-white/10 p-2.5 text-center">
                          <div className="text-[10px] text-white/40 mb-0.5">{m.label}</div>
                          <div className={`text-lg font-bold tabular-nums ${m.color}`}>{m.value}</div>
                        </div>
                      ))}
                    </div>
                  )}
                </>
              )}
            </div>
          </div>
        </div>

        {/* ===== 右侧 ===== */}
        <div className="w-[420px] flex-shrink-0 flex flex-col gap-2 min-h-0">
          {/* 商品排行 */}
          <div className="rounded bg-[#111827] border border-white/10 p-2 flex flex-col min-h-0 basis-[40%]">
            <div className="flex items-center justify-between mb-1 shrink-0">
              <h3 className="text-[11px] font-semibold">商品销售排行</h3>
              <span className="text-[9px] text-white/30">{products.length} 件</span>
            </div>
            <div className="flex-1 min-h-0 overflow-y-auto">
              {products.length === 0 ? (
                <EmptyState text="暂无商品数据" small />
              ) : (
                <ProductRanking products={products} />
              )}
            </div>
          </div>

          {/* 实时互动 */}
          <div className="rounded bg-[#111827] border border-white/10 p-2 flex-1 flex flex-col min-h-0">
            <div className="flex items-center justify-between mb-1 shrink-0">
              <h3 className="text-[11px] font-semibold">实时互动</h3>
              <div className="flex items-center gap-1 text-[9px] text-white/40">
                <CountChip label="弹" count={wsMessages.filter(m => m.type === 'chat').length} color="text-blue-400" />
                <CountChip label="礼" count={wsMessages.filter(m => m.type === 'gift').length} color="text-pink-400" />
                <CountChip label="赞" count={wsMessages.filter(m => m.type === 'like').length} color="text-red-400" />
                <CountChip label="关" count={wsMessages.filter(m => m.type === 'follow').length} color="text-purple-400" />
              </div>
            </div>
            <div className="flex-1 min-h-0">
              <MessageList messages={wsMessages} />
            </div>
          </div>
        </div>
      </div>

      {/* 底部状态条 */}
      {!hasAnyData && (
        <div className="px-5 py-1 bg-amber-500/10 border-t border-amber-500/30 text-[10px] text-amber-300 text-center shrink-0">
          ⓘ 暂未收到罗盘数据。请先在直播控制台开启"经营数据采集"功能。
        </div>
      )}
    </div>
  )
}

// ---------- 子组件 ----------
function EmptyState({ text, small }: { text: string; small?: boolean }) {
  return (
    <div className={`flex items-center justify-center h-full text-white/20 ${small ? 'text-[11px]' : 'text-sm'}`}>
      <TvIcon className={`mr-2 ${small ? 'h-4 w-4' : 'h-6 w-6'}`} />
      {text}
    </div>
  )
}

function CountChip({ label, count, color }: { label: string; count: number; color: string }) {
  if (count === 0) return null
  return (
    <span className={`${color} tabular-nums`}>{label} {count}</span>
  )
}

function MessageList({ messages }: { messages: WSRealtimeMessage[] }) {
  const scrollRef = useRef<HTMLDivElement>(null)
  const [autoScroll, setAutoScroll] = useState(true)
  const prevLenRef = useRef(messages.length)

  useEffect(() => {
    if (autoScroll && messages.length > prevLenRef.current && scrollRef.current) {
      scrollRef.current.scrollTop = scrollRef.current.scrollHeight
    }
    prevLenRef.current = messages.length
  }, [messages.length, autoScroll])

  const handleScroll = () => {
    if (!scrollRef.current) return
    const el = scrollRef.current
    setAutoScroll(el.scrollHeight - el.scrollTop - el.clientHeight < 30)
  }

  if (messages.length === 0) {
    return <EmptyState text="等待实时互动数据..." small />
  }

  const typeMap: Record<WSRealtimeMessageType, { emoji: string; color: string }> = {
    chat:    { emoji: '💬', color: 'text-blue-400' },
    gift:    { emoji: '🎁', color: 'text-pink-400' },
    like:    { emoji: '❤️', color: 'text-red-400' },
    welcome: { emoji: '🚪', color: 'text-green-400' },
    follow:  { emoji: '➕', color: 'text-purple-400' },
    system:  { emoji: 'ℹ️', color: 'text-white/40' },
  }

  return (
    <div ref={scrollRef} onScroll={handleScroll} className="h-full overflow-y-auto pr-1 space-y-1">
      {messages.map((m, i) => {
        const cfg = typeMap[m.type]
        const text = m.type === 'chat' ? m.content
          : m.type === 'gift' ? `送出 ${m.giftName || '礼物'}${m.giftCount && m.giftCount > 1 ? ` ×${m.giftCount}` : ''}`
          : m.type === 'like' ? `点赞${m.count && m.count > 1 ? ` ×${m.count}` : ''}`
          : m.type === 'welcome' ? '进入了直播间'
          : m.type === 'follow' ? '关注了主播'
          : (m.content || '')
        if (m.type === 'system' && !text) return null
        return (
          <div key={`${m.timestamp}-${i}`} className="flex items-start gap-1.5 text-[11px] leading-snug">
            <span className="shrink-0">{cfg.emoji}</span>
            <span className="text-white/50 font-medium shrink-0">{m.user?.name || '匿名'}</span>
            <span className={`${cfg.color} break-all`}>{text}</span>
          </div>
        )
      })}
    </div>
  )
}