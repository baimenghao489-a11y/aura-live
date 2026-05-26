import { ArrowLeftIcon, Loader2Icon } from 'lucide-react'
import React, { useEffect, useState } from 'react'
import { useNavigate, useParams } from 'react-router'
import { Title } from '@/components/common/Title'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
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

  useEffect(() => {
    if (target) {
      setPlatform(target.platform)
      setUrl(target.url)
      setAlias(target.alias || target.hostName)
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
