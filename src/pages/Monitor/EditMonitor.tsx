import { ArrowLeftIcon, Loader2Icon, CheckCircle2Icon, AlertCircleIcon, XCircleIcon, InfoIcon } from 'lucide-react'
import React, { useEffect, useState } from 'react'
import { useNavigate, useParams } from 'react-router'
import { Title } from '@/components/common/Title'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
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

export default function EditMonitorPage() {
  const { targetId } = useParams<{ targetId: string }>()
  const navigate = useNavigate()
  const { toast } = useToast()
  const target = useMonitorStore(s => s.targets.find(t => t.id === targetId))
  const { handleUpdateTarget } = useMonitorActions()
  const [saving, setSaving] = useState(false)

  const [platform, setPlatform] = useState<MonitorPlatform>(target?.platform || 'douyin')
  const [url, setUrl] = useState(target?.url || '')
  const [alias, setAlias] = useState(target?.alias || target?.hostName || '')
  const [interval, setInterval] = useState(target?.interval || 30)

  useEffect(() => {
    if (target) {
      setPlatform(target.platform)
      setUrl(target.url)
      setAlias(target.alias || target.hostName)
      setInterval(target.interval || 30)
    }
  }, [target])

  if (!targetId || !target) {
    return (
      <div className="container py-8">
        <p className="text-muted-foreground">监控目标不存在</p>
        <Button variant="outline" className="mt-4" onClick={() => navigate('/monitor')}>
          返回列表
        </Button>
      </div>
    )
  }

  const handleSave = async () => {
    if (!url.trim()) {
      toast.error('请输入直播间链接')
      return
    }
    setSaving(true)
    const result = await handleUpdateTarget(targetId, {
      platform,
      url: url.trim(),
      alias: alias.trim() || undefined,
      hostName: alias.trim() || url.trim(),
      interval,
    })
    setSaving(false)
    if (result?.ok) {
      toast.success('已保存修改')
      navigate('/monitor')
    } else {
      toast.error(result?.error || '保存失败')
    }
  }

  const currentPlatform = platformOptions.find(p => p.value === platform)

  return (
    <div className="container py-8 space-y-6">
      <div className="flex items-center gap-4">
        <Button variant="ghost" size="icon" onClick={() => navigate('/monitor')}>
          <ArrowLeftIcon className="h-5 w-5" />
        </Button>
        <Title title="编辑监控目标" description="修改主播直播间监控信息" />
      </div>

      <Card className="max-w-2xl">
        <CardHeader>
          <CardTitle>直播间信息</CardTitle>
          <CardDescription>修改监控目标的直播间信息，保存后立即生效</CardDescription>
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
            <Label>备注名称</Label>
            <Input
              placeholder="主播昵称或备注"
              value={alias}
              onChange={e => setAlias(e.target.value)}
            />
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
            <p className="text-xs text-muted-foreground">建议 15~60 秒</p>
          </div>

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
                      ※ 需连接抖店/百应中控台，并在自动回复中开启「电商罗盘」监听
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
            <Button onClick={handleSave} disabled={saving}>
              {saving && <Loader2Icon className="mr-1.5 h-4 w-4 animate-spin" />}
              {saving ? '保存中...' : '保存修改'}
            </Button>
            <Button variant="outline" onClick={() => navigate('/monitor')}>取消</Button>
          </div>
        </CardContent>
      </Card>
    </div>
  )
}
