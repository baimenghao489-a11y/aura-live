import { useEffect, useState } from 'react'
import { BarChart3, Play, Square } from 'lucide-react'
import { IPC_CHANNELS } from 'shared/ipcChannels'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { useAccounts } from '@/hooks/useAccounts'
import { useCurrentLiveControl } from '@/hooks/useLiveControl'

interface BusinessDataStatus {
  running: boolean
  platform: string | null
  startedAt: number | null
  roomId: string | null
  roomName: string | null
}

export default function BusinessDataPage() {
  const { currentAccountId } = useAccounts()
  const platform = useCurrentLiveControl(ctx => ctx.platform)
  const isConnected = useCurrentLiveControl(ctx => ctx.isConnected === 'connected')
  const [status, setStatus] = useState<BusinessDataStatus>({
    running: false,
    platform: null,
    startedAt: null,
    roomId: null,
    roomName: null,
  })
  const [loading, setLoading] = useState(false)

  const loadStatus = async () => {
    try {
      const s = await window.ipcRenderer.invoke(IPC_CHANNELS.tasks.businessData.getStatus)
      setStatus(s)
    } catch {}
  }

  useEffect(() => {
    loadStatus()
    const timer = setInterval(loadStatus, 5000)
    return () => clearInterval(timer)
  }, [])

  const handleStart = async () => {
    if (!currentAccountId) return
    setLoading(true)
    try {
      const ok = await window.ipcRenderer.invoke(IPC_CHANNELS.tasks.businessData.start, currentAccountId, platform || 'douyin')
      if (ok) {
        await loadStatus()
      }
    } finally {
      setLoading(false)
    }
  }

  const handleStop = async () => {
    setLoading(true)
    try {
      await window.ipcRenderer.invoke(IPC_CHANNELS.tasks.businessData.stop)
      await loadStatus()
    } finally {
      setLoading(false)
    }
  }

  return (
    <div className="p-6 space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold flex items-center gap-2">
            <BarChart3 className="w-6 h-6" />
            经营数据
          </h1>
          <p className="text-muted-foreground mt-1">
            通过电商罗盘大屏实时采集直播间的订单、GMV、流量和转化数据
          </p>
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center justify-between">
              数据采集状态
              {status.running && (
                <span className="flex items-center gap-1.5 text-sm font-normal text-emerald-600">
                  <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse" />
                  采集中
                </span>
              )}
            </CardTitle>
            <CardDescription>
              需要先连接抖店/百应中控台
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="grid grid-cols-2 gap-3 text-sm">
              <div className="text-muted-foreground">连接状态</div>
              <div className={isConnected ? 'text-emerald-600 font-medium' : 'text-muted-foreground'}>
                {isConnected ? '已连接' : '未连接'}
              </div>
              <div className="text-muted-foreground">平台</div>
              <div className="font-medium">{platform === 'douyin' ? '抖店' : platform === 'buyin' ? '巨量百应' : '-'}</div>
              {status.running && (
                <>
                  <div className="text-muted-foreground">开始时间</div>
                  <div className="font-medium">{status.startedAt ? new Date(status.startedAt).toLocaleString() : '-'}</div>
                  <div className="text-muted-foreground">直播间</div>
                  <div className="font-medium">{status.roomName || status.roomId || '-'}</div>
                </>
              )}
            </div>

            {isConnected && !status.running && (
              <Button onClick={handleStart} disabled={loading} className="w-full">
                <Play className="w-4 h-4 mr-2" />
                开启数据采集
              </Button>
            )}
            {isConnected && status.running && (
              <Button onClick={handleStop} disabled={loading} variant="destructive" className="w-full">
                <Square className="w-4 h-4 mr-2" />
                停止采集
              </Button>
            )}
            {!isConnected && (
              <div className="text-sm text-muted-foreground text-center py-2">
                请先在「直播控制台」中连接抖店或巨量百应
              </div>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>数据说明</CardTitle>
            <CardDescription>采集的经营数据内容</CardDescription>
          </CardHeader>
          <CardContent className="space-y-3 text-sm">
            <div className="flex items-center gap-2">
              <div className="w-1.5 h-1.5 rounded-full bg-blue-500" />
              <span>实时订单：订单数量、用户支付金额</span>
            </div>
            <div className="flex items-center gap-2">
              <div className="w-1.5 h-1.5 rounded-full bg-green-500" />
              <span>流量数据：曝光-观看率、实时在线人数</span>
            </div>
            <div className="flex items-center gap-2">
              <div className="w-1.5 h-1.5 rounded-full bg-purple-500" />
              <span>转化数据：千次观看成交金额(GPM)、成交转化率</span>
            </div>
            <div className="flex items-center gap-2">
              <div className="w-1.5 h-1.5 rounded-full bg-orange-500" />
              <span>商品数据：商品点击次数、讲解详情</span>
            </div>
            <div className="mt-4 p-3 bg-muted rounded-lg text-xs text-muted-foreground">
              <p className="font-medium mb-1">数据流向</p>
              <p>电商罗盘大屏 → 实时采集 → 自动保存到「监控历史」→ 直播详情页展示</p>
            </div>
          </CardContent>
        </Card>
      </div>

      {status.running && (
        <Card>
          <CardHeader>
            <CardTitle>运行日志</CardTitle>
            <CardDescription>经营数据采集的实时运行日志，详见下方日志面板</CardDescription>
          </CardHeader>
          <CardContent>
            <div className="text-sm text-muted-foreground">
              日志以 <code className="bg-muted px-1 rounded">[CompassListener]</code> 开头显示在底部日志面板中
            </div>
          </CardContent>
        </Card>
      )}
    </div>
  )
}
