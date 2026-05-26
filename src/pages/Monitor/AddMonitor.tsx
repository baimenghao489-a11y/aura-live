import { ArrowLeftIcon } from 'lucide-react'
import React, { useState } from 'react'
import { useNavigate } from 'react-router'
import { Title } from '@/components/common/Title'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Switch } from '@/components/ui/switch'
import { useToast } from '@/hooks/useToast'
import { useMonitorActions, useMonitorStore } from '@/hooks/useMonitor'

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

          {url && alias && (
            <div className="bg-muted/50 rounded-lg p-3 text-sm">
              <p className="font-medium">预览</p>
              <p className="text-muted-foreground mt-1">
                {platformOptions.find(p => p.value === platform)?.label} / {alias} / {url}
              </p>
            </div>
          )}

          <div className="flex gap-3 pt-4">
            <Button onClick={handleSubmit}>确认添加</Button>
            <Button variant="outline" onClick={() => navigate('/monitor')}>取消</Button>
          </div>
        </CardContent>
      </Card>
    </div>
  )
}
