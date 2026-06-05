import { BarChart3Icon, PlayIcon, SquareIcon, Loader2Icon, CheckCircle2Icon, AlertCircleIcon } from 'lucide-react'
import { useEffect, useState } from 'react'
import { IPC_CHANNELS } from 'shared/ipcChannels'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { useAccounts } from '@/hooks/useAccounts'
import { useCurrentLiveControl } from '@/hooks/useLiveControl'
import { useToast } from '@/hooks/useToast'

interface BusinessDataStatus {
  running: boolean
  platform: string | null
  startedAt: number | null
  roomId: string | null
  roomName: string | null
}

export default function BusinessDataCard() {
  const { toast } = useToast()
  const { currentAccountId } = useAccounts()
  const platform = useCurrentLiveControl(ctx => ctx.platform)
  const isConnected = useCurrentLiveControl(ctx => ctx.isConnected === 'connected')
  const [status, setStatus] = useState<BusinessDataStatus>({
    running: false, platform: null, startedAt: null, roomId: null, roomName: null,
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
      if (ok) await loadStatus()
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

  // 仅在抖店/百应平台显示
  if (platform !== 'douyin' && platform !== 'buyin') return null

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <BarChart3Icon className="h-5 w-5" />
          经营数据采集
          {status.running && (
            <span className="flex items-center gap-1 text-sm font-normal text-emerald-600 ml-auto">
              <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse" />
              采集中
            </span>
          )}
        </CardTitle>
        <CardDescription>
          通过电商罗盘大屏实时采集直播间的订单、GMV、流量和转化数据
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        {/* 状态信息 */}
        <div className="grid grid-cols-2 gap-2 text-sm">
          <div className="text-muted-foreground">连接状态</div>
          <div className={isConnected ? 'text-emerald-600 font-medium' : 'text-muted-foreground'}>
            {isConnected ? '已连接' : '未连接'}
          </div>
          <div className="text-muted-foreground">平台</div>
          <div className="font-medium">{platform === 'douyin' ? '抖店' : '巨量百应'}</div>
          {status.running && (
            <>
              <div className="text-muted-foreground">开始时间</div>
              <div className="font-medium">{status.startedAt ? new Date(status.startedAt).toLocaleString() : '-'}</div>
            </>
          )}
        </div>

        {/* 操作按钮 */}
        {isConnected && !status.running && (
          <Button onClick={handleStart} disabled={loading} className="w-full gap-2">
            {loading ? <Loader2Icon className="h-4 w-4 animate-spin" /> : <PlayIcon className="h-4 w-4" />}
            开启数据采集
          </Button>
        )}
        {isConnected && status.running && (
          <Button onClick={handleStop} disabled={loading} variant="destructive" className="w-full gap-2">
            {loading ? <Loader2Icon className="h-4 w-4 animate-spin" /> : <SquareIcon className="h-4 w-4" />}
            停止采集
          </Button>
        )}
        {!isConnected && (
          <div className="flex items-center gap-2 text-sm text-muted-foreground justify-center py-1">
            <AlertCircleIcon className="h-4 w-4" />
            请先连接控制台后再开启数据采集
          </div>
        )}
      </CardContent>
    </Card>
  )
}
