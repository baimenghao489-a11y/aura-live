import { ArrowLeftIcon, CheckCircle2Icon, AlertCircleIcon, XCircleIcon, InfoIcon, Loader2Icon } from 'lucide-react'
import React, { useEffect, useMemo, useState } from 'react'
import { useNavigate } from 'react-router'
import { Title } from '@/components/common/Title'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Switch } from '@/components/ui/switch'
import { useToast } from '@/hooks/useToast'
import { useMonitorActions, useMonitorStore } from '@/hooks/useMonitor'
import { IPC_CHANNELS } from 'shared/ipcChannels'

const platformOptions: { value: MonitorPlatform; label: string; placeholder: string }[] = [
  { value: 'douyin', label: '抖音', placeholder: 'https://live.douyin.com/...' },
  { value: 'kuaishou', label: '快手', placeholder: 'https://live.kuaishou.com/...' },
  { value: 'wxchannel', label: '视频号', placeholder: 'https://channels.weixin.qq.com/...' },
  { value: 'taobao', label: '淘宝', placeholder: 'https://taobao.com/...' },
  { value: 'bilibili', label: 'B站', placeholder: 'https://live.bilibili.com/...' },
  { value: 'huya', label: '虎牙', placeholder: 'https://huya.com/...' },
  { value: 'douyu', label: '斗鱼', placeholder: 'https://douyu.com/...' },
  { value: 'xiaohongshu', label: '小红书', placeholder: 'https://xiaohongshu.com/...' },
]

export default function AddMonitorPage() {
  const navigate = useNavigate()
  const { toast } = useToast()
  const { handleAddTarget } = useMonitorActions()
  const targets = useMonitorStore(s => s.targets)

  const [platform, setPlatform] = useState<MonitorPlatform>('douyin')
  const [url, setUrl] = useState('')
  const [alias, setAlias] = useState('')
  const [enableRecording, setEnableRecording] = useState(false)
  const [interval, setInterval] = useState(30)
  const [loadingConfig, setLoadingConfig] = useState(true)

  useEffect(() => {
    Promise.all([
      window.ipcRenderer.invoke(IPC_CHANNELS.tasks.recording.getConfig),
      window.ipcRenderer.invoke(IPC_CHANNELS.app.loadMonitorConfig),
    ]).then(([recConfig, monitorConfig]: [RecordingConfig, MonitorConfig | null]) => {
      if (recConfig?.autoRecord) {
        setEnableRecording(true)
      }
      if (monitorConfig?.liveCheckInterval) {
        setInterval(monitorConfig.liveCheckInterval)
      }
    }).catch(() => {}).finally(() => setLoadingConfig(false))
  }, [])

  const currentPlatform = platformOptions.find(p => p.value === platform)

  const handleSubmit = async () => {
    if (!url.trim()) {
      toast.error('请输入直播间链接')
      return
    }

    const target: LiveMonitorTarget = {
      id: crypto.randomUUID(),
      platform,
      url: url.trim(),
      hostName: alias.trim() || url.trim(),
      alias: alias.trim() || undefined,
      interval,
      enableRecording,
      createdAt: Date.now(),
    }

    await handleAddTarget(target)
    toast.success(`已添加监控: ${target.alias || target.hostName}`)
    navigate('/monitor')
  }

  return (
    <div className="container py-8 space-y-6">
      <div className="flex items-center gap-4">
        <Button variant="ghost" size="icon" onClick={() => navigate('/monitor')}>
          <ArrowLeftIcon className="h-5 w-5" />
        </Button>
        <Title title="添加监控目标" description="输入主播直播间信息开始监控" />
      </div>

      <div className="flex items-center justify-between bg-muted/50 border border-dashed rounded-lg px-4 py-3 text-sm">
        <div className="flex items-center gap-2 text-muted-foreground">
          <InfoIcon className="h-4 w-4" />
          <span>需要查看实时订单、GMV 等经营数据？</span>
        </div>
        <Button variant="link" size="sm" onClick={() => navigate('/business-data')} className="gap-1">
          前往经营数据
          <ArrowLeftIcon className="h-3 w-3 rotate-180" />
        </Button>
      </div>

      <Card className="max-w-2xl">
        <CardHeader>
          <CardTitle>直播间信息</CardTitle>
          <CardDescription>填写需要监控的主播直播间信息</CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="space-y-2">
            <Label>直播平台</Label>
            <Select value={platform} onValueChange={v => setPlatform(v as MonitorPlatform)}>
              <SelectTrigger>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {platformOptions.map(opt => (
                  <SelectItem key={opt.value} value={opt.value}>{opt.label}</SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          <div className="space-y-2">
            <Label>直播间链接</Label>
            <Input
              placeholder={currentPlatform?.placeholder}
              value={url}
              onChange={e => setUrl(e.target.value)}
            />
          </div>

          <div className="space-y-2">
            <Label>备注名称（可选）</Label>
            <Input
              placeholder="主播昵称或备注"
              value={alias}
              onChange={e => setAlias(e.target.value)}
            />
          </div>

          <div className="flex items-center justify-between">
            <div>
              <Label className="text-sm font-medium">自动录制</Label>
              <p className="text-xs text-muted-foreground">检测到开播后自动开始录制</p>
            </div>
            <Switch checked={enableRecording} onCheckedChange={setEnableRecording} />
          </div>

          <div className="space-y-2">
            <Label>检测间隔（秒）</Label>
            <div className="flex items-center gap-2">
              <Input
                type="number"
                min={5}
                max={600}
                value={interval}
                onChange={e => setInterval(Math.max(5, Math.min(600, parseInt(e.target.value) || 30)))}
                className="w-24"
              />
              <span className="text-xs text-muted-foreground">
                {interval < 60 ? `每 ${interval} 秒检测一次` : `每 ${Math.round(interval / 60)} 分钟检测一次`}
              </span>
            </div>
            <p className="text-xs text-muted-foreground">建议 15~60 秒。越短检测越及时但请求越多</p>
          </div>

          {url && alias && (
            <div className="bg-muted/50 rounded-lg p-3 text-sm">
              <p className="font-medium">预览</p>
              <p className="text-muted-foreground mt-1">
                {platformOptions.find(p => p.value === platform)?.label} / {alias} / {url}
              </p>
            </div>
          )}

          <Card className="border-dashed">
            <CardHeader className="pb-2">
              <CardTitle className="text-sm font-medium flex items-center gap-1.5">
                <InfoIcon className="h-4 w-4 text-muted-foreground" />
                数据能力说明
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-2.5 text-sm">
              <div className="flex items-start gap-2">
                <CheckCircle2Icon className="h-4 w-4 text-green-500 mt-0.5 shrink-0" />
                <div>
                  <span className="font-medium">基础监控</span>
                  <p className="text-xs text-muted-foreground">开播状态、观看人数、点赞数、粉丝数，自动获取</p>
                </div>
              </div>
              <div className="flex items-start gap-2">
                <CheckCircle2Icon className="h-4 w-4 text-green-500 mt-0.5 shrink-0" />
                <div>
                  <span className="font-medium">实时互动</span>
                  <p className="text-xs text-muted-foreground">弹幕、礼物、关注、进场提醒，自动获取</p>
                </div>
              </div>
              {platform === 'douyin' ? (
                <div className="flex items-start gap-2">
                  <AlertCircleIcon className="h-4 w-4 text-amber-500 mt-0.5 shrink-0" />
                  <div>
                    <span className="font-medium">经营数据</span>
                    <p className="text-xs text-muted-foreground">
                      订单、GMV、UV价值、流量来源占比（推荐/广场/搜索/短视频）
                    </p>
                    <p className="text-xs text-amber-600 mt-0.5">
                      ※ 需连接抖店/百应中控台，然后前往
                      <button
                        onClick={() => navigate('/business-data')}
                        className="text-primary hover:underline font-medium mx-0.5"
                      >
                        经营数据
                      </button>
                      页面开启数据采集
                    </p>
                  </div>
                </div>
              ) : (
                <div className="flex items-start gap-2">
                  <XCircleIcon className="h-4 w-4 text-muted-foreground mt-0.5 shrink-0" />
                  <div>
                    <span className="text-muted-foreground">经营数据</span>
                    <p className="text-xs text-muted-foreground">当前平台暂不支持获取订单和流量数据</p>
                  </div>
                </div>
              )}
            </CardContent>
          </Card>

          <div className="flex gap-3 pt-4">
            <Button onClick={handleSubmit}>确认添加</Button>
            <Button variant="outline" onClick={() => navigate('/monitor')}>取消</Button>
          </div>
        </CardContent>
      </Card>
    </div>
  )
}
