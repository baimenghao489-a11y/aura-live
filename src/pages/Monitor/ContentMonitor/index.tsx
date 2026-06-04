import { Loader2Icon, PlusIcon, RefreshCwIcon, Trash2Icon, InfoIcon, ExternalLinkIcon, BellIcon, BellOffIcon } from 'lucide-react'
import { useEffect, useState } from 'react'
import { useNavigate } from 'react-router'
import { Title } from '@/components/common/Title'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Switch } from '@/components/ui/switch'
import { Badge } from '@/components/ui/badge'
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { useToast } from '@/hooks/useToast'
import { IPC_CHANNELS } from 'shared/ipcChannels'
import {
  useContentMonitor,
  platformLabels,
  platformIcons,
} from '@/hooks/useContentMonitor'
import type { ContentMonitorTarget } from '@/hooks/useContentMonitor'

function formatTime(ts: number | undefined): string {
  if (!ts) return '-'
  const d = new Date(ts)
  const now = Date.now()
  const diff = now - ts
  if (diff < 60000) return '刚刚'
  if (diff < 3600000) return `${Math.floor(diff / 60000)} 分钟前`
  if (diff < 86400000) return `${Math.floor(diff / 3600000)} 小时前`
  if (diff < 604800000) return `${Math.floor(diff / 86400)} 天前`
  return d.toLocaleDateString('zh-CN')
}

const platformOptions = Object.keys(platformLabels)

export default function ContentMonitorPage() {
  const targets = useContentMonitor(s => s.targets)
  const loaded = useContentMonitor(s => s.loaded)
  const loadTargets = useContentMonitor(s => s.loadTargets)
  const addTarget = useContentMonitor(s => s.addTarget)
  const updateTarget = useContentMonitor(s => s.updateTarget)
  const deleteTarget = useContentMonitor(s => s.deleteTarget)
  const { toast } = useToast()
  const navigate = useNavigate()

  const [showAddDialog, setShowAddDialog] = useState(false)
  const [addForm, setAddForm] = useState({ platform: 'douyin', authorId: '', authorName: '', homeUrl: '', isNotify: true, notifyScheduleTime: '', checkIntervalSeconds: 3600 })
  const [saving, setSaving] = useState(false)

  useEffect(() => {
    if (!loaded) loadTargets()
    // Load default interval from settings
    window.ipcRenderer.invoke(IPC_CHANNELS.app.loadMonitorConfig).then((config: MonitorConfig | null) => {
      if (config?.contentCheckInterval) {
        setAddForm(prev => ({ ...prev, checkIntervalSeconds: config.contentCheckInterval! }))
      }
    }).catch(() => {})
  }, [loaded, loadTargets])

  async function handleAdd() {
    if (!addForm.authorId || !addForm.authorName) {
      toast.error('请填写完整信息')
      return
    }
    setSaving(true)
    try {
      await addTarget({
        platform: addForm.platform,
        authorId: addForm.authorId,
        authorName: addForm.authorName,
        homeUrl: addForm.homeUrl || undefined,
        isNotify: addForm.isNotify,
        notifyScheduleTime: addForm.notifyScheduleTime || undefined,
        checkIntervalSeconds: addForm.checkIntervalSeconds,
      })
      setShowAddDialog(false)
      setAddForm({ platform: 'douyin', authorId: '', authorName: '', homeUrl: '', isNotify: true, notifyScheduleTime: '', checkIntervalSeconds: 3600 })
      toast.success('添加成功')
    } catch (e: any) {
      toast.error(e.message || '添加失败')
    }
    setSaving(false)
  }

  async function handleToggle(target: ContentMonitorTarget) {
    await updateTarget(target.id, { isEnabled: !target.isEnabled })
    toast.success(target.isEnabled ? '已暂停监测' : '已恢复监测')
  }

  async function handleDelete(id: string) {
    await deleteTarget(id)
    toast.success('已删除')
  }

  return (
    <div className="container py-8 space-y-6">
      <div className="flex items-center justify-between">
        <Title title="内容监测" description="监测多平台博主的内容更新动态，第一时间发现新作品" />
        <div className="flex items-center gap-2">
          <Button variant="outline" size="sm" onClick={() => loadTargets()}>
            <RefreshCwIcon className="mr-1.5 h-4 w-4" />
            刷新
          </Button>
          <Button onClick={() => setShowAddDialog(true)}>
            <PlusIcon className="mr-2 h-4 w-4" />
            添加博主
          </Button>
        </div>
      </div>

      {!loaded ? (
        <div className="flex justify-center py-12">
          <Loader2Icon className="h-6 w-6 animate-spin text-muted-foreground" />
        </div>
      ) : targets.length === 0 ? (
        <Card className="border-dashed">
          <CardContent className="py-12 text-center">
            <p className="text-muted-foreground mb-4">尚未添加任何监测博主</p>
            <p className="text-xs text-muted-foreground mb-4">添加后系统将定期检查博主的内容更新，发现新内容时自动推送通知</p>
            <Button onClick={() => setShowAddDialog(true)} variant="secondary">
              <PlusIcon className="mr-2 h-4 w-4" />
              添加博主
            </Button>
          </CardContent>
        </Card>
      ) : (
        <div className="space-y-4">
          {targets.map(target => (
            <Card key={target.id} className="hover:shadow-sm transition-shadow">
              <CardHeader className="pb-3">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-3">
                    <span className="text-xl">{platformIcons[target.platform] || '📡'}</span>
                    <div>
                      <div className="flex items-center gap-2">
                        <CardTitle className="text-sm">{target.authorName}</CardTitle>
                        {!target.isEnabled && <Badge variant="outline" className="text-xs">已暂停</Badge>}
                      </div>
                      <div className="text-xs text-muted-foreground">
                        {platformLabels[target.platform] || target.platform}
                        <span className="mx-1">·</span>
                        ID: {target.authorId}
                        {target.isNotify ? (
                          <>
                            <span className="mx-1">·</span>
                            <BellIcon className="inline h-3 w-3 align-text-top text-primary" />
                            {target.notifyScheduleTime && <span className="ml-1">{target.notifyScheduleTime}</span>}
                          </>
                        ) : (
                          <>
                            <span className="mx-1">·</span>
                            <BellOffIcon className="inline h-3 w-3 align-text-top text-muted-foreground" />
                          </>
                        )}
                        <span className="mx-1">·</span>
                        每 {target.checkIntervalSeconds}s
                      </div>
                    </div>
                  </div>
                  <div className="flex items-center gap-2">
                    {target.lastCheckAt && (
                      <span className="text-xs text-muted-foreground whitespace-nowrap">
                        {formatTime(target.lastCheckAt)}
                      </span>
                    )}
                    <Button variant="default" size="sm" onClick={() => navigate(`/monitor/content/${target.id}`)}>
                      <ExternalLinkIcon className="mr-1.5 h-4 w-4" />
                      查看内容
                    </Button>
                    <Button variant="ghost" size="sm" onClick={() => handleDelete(target.id)}>
                      <Trash2Icon className="h-4 w-4 text-destructive" />
                    </Button>
                    <Switch checked={target.isEnabled} onCheckedChange={() => handleToggle(target)} />
                  </div>
                </div>
              </CardHeader>
            </Card>
          ))}
        </div>
      )}

      <Dialog open={showAddDialog} onOpenChange={setShowAddDialog}>
        <DialogContent className="sm:max-w-[460px]">
          <DialogHeader>
            <DialogTitle>添加监测博主</DialogTitle>
          </DialogHeader>
          <div className="space-y-4 py-4">
            <div className="space-y-2">
              <Label>平台</Label>
              <Select value={addForm.platform} onValueChange={v => setAddForm({ ...addForm, platform: v })}>
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {platformOptions.map(p => (
                    <SelectItem key={p} value={p}>
                      {platformIcons[p] || '📡'} {platformLabels[p] || p}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-2">
              <Label>博主 ID <span className="text-destructive">*</span></Label>
              <Input
                value={addForm.authorId}
                onChange={e => setAddForm({ ...addForm, authorId: e.target.value })}
                placeholder="例如 B站 uid、抖音 sec_uid"
              />
              <div className="flex items-start gap-1.5 text-xs text-muted-foreground">
                <InfoIcon className="h-3.5 w-3.5 mt-0.5 flex-shrink-0" />
                <div>
                  <p className="font-medium mb-0.5">各平台 ID 获取方式：</p>
                  <ul className="space-y-0.5 list-disc list-inside">
                    <li><b>抖音 sec_uid</b>：打开博主主页，URL 中 <code className="bg-muted px-1 rounded">/user/</code> 后面到 <code className="bg-muted px-1 rounded">?</code> 之前的部分</li>
                    <li><b>B站 uid</b>：打开博主空间，URL 中 <code className="bg-muted px-1 rounded">space.bilibili.com/</code> 后面的数字</li>
                    <li><b>微博 uid</b>：打开博主主页，URL 中 <code className="bg-muted px-1 rounded">weibo.com/u/</code> 后面的数字</li>
                  </ul>
                </div>
              </div>
            </div>
            <div className="space-y-2">
              <Label>博主名称 <span className="text-destructive">*</span></Label>
              <Input
                value={addForm.authorName}
                onChange={e => setAddForm({ ...addForm, authorName: e.target.value })}
                placeholder="博主昵称，用于显示"
              />
            </div>
            <div className="space-y-2">
              <Label>主页地址</Label>
              <Input
                value={addForm.homeUrl}
                onChange={e => setAddForm({ ...addForm, homeUrl: e.target.value })}
                placeholder="博主首页链接（选填）"
              />
            </div>
            <div className="space-y-2">
              <Label>检测间隔（秒）</Label>
              <div className="flex items-center gap-2">
                <Input
                  type="number"
                  min={60}
                  max={86400}
                  value={addForm.checkIntervalSeconds}
                  onChange={e => setAddForm({ ...addForm, checkIntervalSeconds: Math.max(60, Math.min(86400, parseInt(e.target.value) || 3600)) })}
                  className="w-24"
                />
                <span className="text-xs text-muted-foreground">
                  {addForm.checkIntervalSeconds < 3600
                    ? `每 ${Math.round(addForm.checkIntervalSeconds / 60)} 分钟`
                    : `每 ${Math.round(addForm.checkIntervalSeconds / 3600)} 小时`}
                </span>
              </div>
              <p className="text-xs text-muted-foreground">建议 1800~7200 秒（30 分钟~2 小时）</p>
            </div>
            <div className="space-y-3 border-t pt-4">
              <Label>推送通知</Label>
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  {addForm.isNotify ? <BellIcon className="h-4 w-4 text-primary" /> : <BellOffIcon className="h-4 w-4 text-muted-foreground" />}
                  <span className="text-sm">{addForm.isNotify ? '检测到新内容时推送通知' : '不推送通知'}</span>
                </div>
                <Switch checked={addForm.isNotify} onCheckedChange={v => setAddForm({ ...addForm, isNotify: v })} />
              </div>
              {addForm.isNotify && (
                <div className="flex items-center gap-2 pl-6">
                  <Input
                    type="time"
                    value={addForm.notifyScheduleTime}
                    onChange={e => setAddForm({ ...addForm, notifyScheduleTime: e.target.value })}
                    className="w-[140px]"
                  />
                  <span className="text-xs text-muted-foreground">定时推送（留空则立即推送）</span>
                </div>
              )}
            </div>
          </div>
          <div className="flex justify-end gap-2">
            <Button variant="outline" onClick={() => setShowAddDialog(false)}>取消</Button>
            <Button onClick={handleAdd} disabled={saving}>
              {saving && <Loader2Icon className="mr-2 h-4 w-4 animate-spin" />}
              添加
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  )
}
