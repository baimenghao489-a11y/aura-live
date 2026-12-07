import { ArrowLeftIcon } from 'lucide-react'
import React, { useEffect } from 'react'
import { useNavigate } from 'react-router'
import { Title } from '@/components/common/Title'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Switch } from '@/components/ui/switch'
import { useToast } from '@/hooks/useToast'
import { useRecordingActions, useRecordingStore } from '@/hooks/useRecording'

export default function RecordingSettingsPage() {
  const navigate = useNavigate()
  const { toast } = useToast()
  const config = useRecordingStore(s => s.config)
  const { loadConfig, updateConfig } = useRecordingActions()

  useEffect(() => {
    loadConfig()
  }, [])

  const handleSave = async () => {
    await updateConfig(config)
    toast.success('录制设置已保存')
  }

  return (
    <div className="container py-8 space-y-6">
      <div className="flex items-center gap-4">
        <Button variant="ghost" size="icon" onClick={() => navigate('/record')}>
          <ArrowLeftIcon className="h-5 w-5" />
        </Button>
        <Title title="录制设置" description="配置直播录制参数" />
      </div>

      <Card className="max-w-2xl">
        <CardHeader>
          <CardTitle>基本设置</CardTitle>
          <CardDescription>配置录制输出目录、格式等参数</CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="space-y-2">
            <Label>输出目录</Label>
            <Input
              placeholder="默认: ./Videos"
              value={config.outputDir}
              onChange={e => updateConfig({ outputDir: e.target.value })}
            />
          </div>

          <div className="space-y-2">
            <Label>录制格式</Label>
            <Select
              value={config.format}
              onValueChange={v => updateConfig({ format: v as RecordingConfig['format'] })}
            >
              <SelectTrigger>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="flv">FLV</SelectItem>
                <SelectItem value="mp4">MP4</SelectItem>
                <SelectItem value="ts">TS</SelectItem>
              </SelectContent>
            </Select>
          </div>

          <div className="space-y-2">
            <Label>录制画质</Label>
            <Select
              value={config.quality}
              onValueChange={v => updateConfig({ quality: v as RecordingConfig['quality'] })}
            >
              <SelectTrigger>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="best">最高画质</SelectItem>
                <SelectItem value="medium">中等画质</SelectItem>
                <SelectItem value="low">低画质</SelectItem>
              </SelectContent>
            </Select>
          </div>

          <div className="space-y-2">
            <Label>分段时长（秒）</Label>
            <Input
              type="number"
              placeholder="3600"
              value={config.segmentDuration}
              onChange={e => updateConfig({ segmentDuration: Number(e.target.value) })}
            />
            <p className="text-xs text-muted-foreground">每录制多长时间自动分段，0 表示不分段</p>
          </div>

          <div className="space-y-2">
            <Label>文件保留天数</Label>
            <Input
              type="number"
              placeholder="30"
              value={config.maxRetentionDays}
              onChange={e => updateConfig({ maxRetentionDays: Number(e.target.value) })}
            />
            <p className="text-xs text-muted-foreground">超过此天数的文件将被自动清理，0 表示不清理</p>
          </div>

          <div className="flex items-center justify-between">
            <div>
              <Label className="text-sm font-medium">监控到开播自动录制</Label>
              <p className="text-xs text-muted-foreground">开启后，监控到主播开播将自动开始录制</p>
            </div>
            <Switch
              checked={config.autoRecord}
              onCheckedChange={v => updateConfig({ autoRecord: v })}
            />
          </div>

          <Button onClick={handleSave}>保存设置</Button>
        </CardContent>
      </Card>
    </div>
  )
}
