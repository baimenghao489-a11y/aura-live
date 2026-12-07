import { BellIcon, PlusIcon, Trash2Icon, SendIcon, CheckCircle2Icon, XCircleIcon, Loader2Icon } from 'lucide-react'
import { useEffect, useState } from 'react'
import { Title } from '@/components/common/Title'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Switch } from '@/components/ui/switch'
import { Badge } from '@/components/ui/badge'
import { Separator } from '@/components/ui/separator'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from '@/components/ui/dialog'
import { useToast } from '@/hooks/useToast'

interface ChannelField {
  key: string
  label: string
  placeholder: string
  required: boolean
}

interface ChannelType {
  value: string
  label: string
  configFields: ChannelField[]
}

interface ChannelData {
  id: string
  name: string
  channelType: string
  config: Record<string, string>
  isEnabled: boolean
}

interface TestResult {
  success: boolean
  channelId: string
  channelName: string
  error?: string
}

const channelIcons: Record<string, string> = {
  wechat_bot: '💬',
  wecom_app: '🏢',
  feishu_bot: '🐦',
  dingtalk_bot: '🔷',
  telegram_bot: '✈️',
  server_chan_turbo: '🔔',
  bark: '🍎',
  email: '📧',
  custom_webhook: '🔗',
}

export default function NotifySettings() {
  const [channels, setChannels] = useState<ChannelData[]>([])
  const [channelTypes, setChannelTypes] = useState<ChannelType[]>([])
  const [showDialog, setShowDialog] = useState(false)
  const [editingId, setEditingId] = useState<string | null>(null)
  const [form, setForm] = useState({ name: '', channelType: '', config: {} as Record<string, string> })
  const [testingId, setTestingId] = useState<string | null>(null)
  const [testingAll, setTestingAll] = useState(false)
  const [testResults, setTestResults] = useState<Record<string, { success: boolean; error?: string }> | null>(null)
  const { toast } = useToast()

  useEffect(() => {
    loadChannels()
    loadChannelTypes()
  }, [])

  async function loadChannels() {
    try {
      const result: any = await window.ipcRenderer.invoke('tasks:notifier:getChannels' as any)
      if (Array.isArray(result)) setChannels(result)
    } catch {}
  }

  async function loadChannelTypes() {
    try {
      const result: any = await window.ipcRenderer.invoke('tasks:notifier:getChannelTypes' as any)
      if (Array.isArray(result)) setChannelTypes(result)
    } catch {}
  }

  function openAddDialog() {
    setEditingId(null)
    setForm({ name: '', channelType: '', config: {} })
    setShowDialog(true)
  }

  function openEditDialog(ch: ChannelData) {
    setEditingId(ch.id)
    setForm({ name: ch.name, channelType: ch.channelType, config: { ...ch.config } })
    setShowDialog(true)
  }

  async function saveChannel() {
    if (!form.name || !form.channelType) return
    try {
      if (editingId) {
        await window.ipcRenderer.invoke('tasks:notifier:updateChannel' as any, {
          id: editingId,
          updates: { name: form.name, config: form.config },
        })
      } else {
        await window.ipcRenderer.invoke('tasks:notifier:addChannel' as any, {
          name: form.name,
          channelType: form.channelType,
          config: form.config,
        })
      }
      setShowDialog(false)
      loadChannels()
      toast.success(editingId ? '渠道已更新' : '渠道已添加')
    } catch (e: any) {
      toast.error(e.message || '保存失败')
    }
  }

  async function deleteChannel(id: string) {
    try {
      await window.ipcRenderer.invoke('tasks:notifier:deleteChannel' as any, { id })
      loadChannels()
      toast.success('渠道已删除')
    } catch (e: any) {
      toast.error(e.message || '删除失败')
    }
  }

  async function toggleChannel(id: string, enabled: boolean) {
    try {
      await window.ipcRenderer.invoke('tasks:notifier:updateChannel' as any, {
        id,
        updates: { isEnabled: enabled },
      })
      loadChannels()
    } catch {}
  }

  async function testChannel(id: string) {
    setTestingId(id)
    setTestResults(null)
    try {
      const result: any = await window.ipcRenderer.invoke('tasks:notifier:test' as any, { channelId: id })
      if (result?.success) {
        toast.success('测试消息发送成功')
      } else {
        toast.error(result?.error || '测试发送失败')
      }
    } catch (e: any) {
      toast.error(e.message || '测试失败')
    }
    setTestingId(null)
  }

  async function testAllChannels() {
    setTestingAll(true)
    setTestResults(null)
    try {
      const results: any = await window.ipcRenderer.invoke('tasks:notifier:testAll' as any)
      if (Array.isArray(results)) {
        const resultMap: Record<string, { success: boolean; error?: string }> = {}
        for (const r of results) {
          resultMap[r.channelId] = { success: r.success, error: r.error }
        }
        setTestResults(resultMap)

        const successCount = results.filter((r: TestResult) => r.success).length
        const failCount = results.length - successCount
        if (failCount === 0) {
          toast.success(`全部 ${results.length} 个渠道测试通过 🎉`)
        } else {
          toast.error(`${successCount}/${results.length} 个渠道测试通过，${failCount} 个失败，请检查配置`)
        }
      }
    } catch (e: any) {
      toast.error(e.message || '测试失败')
    }
    setTestingAll(false)
  }

  const selectedType = channelTypes.find(t => t.value === form.channelType)

  return (
    <div className="container py-8 space-y-6">
      <div className="flex items-center justify-between">
        <Title title="通知渠道" description="配置直播回顾的推送渠道，支持企业微信/飞书/钉钉/Telegram/Server酱/Bark/邮件等" />
        <div className="flex items-center gap-2">
          <Button
            variant="outline"
            onClick={testAllChannels}
            disabled={testingAll || channels.length === 0}
          >
            {testingAll ? (
              <Loader2Icon className="mr-2 h-4 w-4 animate-spin" />
            ) : (
              <SendIcon className="mr-2 h-4 w-4" />
            )}
            {testingAll ? '测试中...' : '测试全部'}
          </Button>
          <Button onClick={openAddDialog}>
            <PlusIcon className="mr-2 h-4 w-4" />
            添加渠道
          </Button>
        </div>
      </div>

      {channels.length === 0 ? (
        <Card className="border-dashed">
          <CardContent className="py-12 text-center">
            <BellIcon className="mx-auto h-10 w-10 text-muted-foreground/50 mb-4" />
            <p className="text-muted-foreground mb-4">尚未配置任何通知渠道</p>
            <p className="text-xs text-muted-foreground mb-4">添加企业微信/飞书/钉钉/Server酱/Bark/邮件等渠道，直播结束后自动推送回顾总结</p>
            <Button onClick={openAddDialog} variant="secondary">
              <PlusIcon className="mr-2 h-4 w-4" />
              添加渠道
            </Button>
          </CardContent>
        </Card>
      ) : (
        <div className="space-y-4">
          {channels.map(ch => {
            const testResult = testResults?.[ch.id]
            return (
              <Card key={ch.id}>
                <CardHeader className="pb-2">
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-3">
                      <span className="text-xl">{channelIcons[ch.channelType] || '📡'}</span>
                      <div>
                        <div className="flex items-center gap-2">
                          <CardTitle className="text-sm">{ch.name}</CardTitle>
                          {testResult && (
                            <Badge variant={testResult.success ? 'default' : 'destructive'} className="text-xs">
                              {testResult.success ? (
                                <><CheckCircle2Icon className="mr-1 h-3 w-3" />连通</>
                              ) : (
                                <><XCircleIcon className="mr-1 h-3 w-3" />失败</>
                              )}
                            </Badge>
                          )}
                        </div>
                        <div className="text-xs text-muted-foreground">
                          {channelTypes.find(t => t.value === ch.channelType)?.label || ch.channelType}
                          {testResult && !testResult.success && testResult.error && (
                            <span className="text-destructive ml-2">({testResult.error})</span>
                          )}
                        </div>
                      </div>
                    </div>
                    <div className="flex items-center gap-2">
                      <Button
                        variant="outline"
                        size="sm"
                        onClick={() => testChannel(ch.id)}
                        disabled={testingId === ch.id}
                      >
                        <SendIcon className="mr-1 h-3 w-3" />
                        {testingId === ch.id ? '测试中...' : '测试'}
                      </Button>
                      <Button variant="ghost" size="sm" onClick={() => openEditDialog(ch)}>
                        编辑
                      </Button>
                      <Button variant="ghost" size="sm" onClick={() => deleteChannel(ch.id)}>
                        <Trash2Icon className="h-4 w-4 text-destructive" />
                      </Button>
                      <Switch
                        checked={ch.isEnabled}
                        onCheckedChange={v => toggleChannel(ch.id, v)}
                      />
                    </div>
                  </div>
                </CardHeader>
              </Card>
            )
          })}
        </div>
      )}

      <Dialog open={showDialog} onOpenChange={setShowDialog}>
        <DialogContent className="sm:max-w-[500px]">
          <DialogHeader>
            <DialogTitle>{editingId ? '编辑渠道' : '添加渠道'}</DialogTitle>
          </DialogHeader>
          <div className="space-y-4 py-4">
            <div className="space-y-2">
              <Label>渠道名称</Label>
              <Input
                value={form.name}
                onChange={e => setForm({ ...form, name: e.target.value })}
                placeholder="例如：运营群机器人"
              />
            </div>
            {!editingId && (
              <div className="space-y-2">
                <Label>渠道类型</Label>
                <Select value={form.channelType} onValueChange={v => setForm({ ...form, channelType: v, config: {} })}>
                  <SelectTrigger>
                    <SelectValue placeholder="选择渠道类型" />
                  </SelectTrigger>
                  <SelectContent>
                    {channelTypes.map(ct => (
                      <SelectItem key={ct.value} value={ct.value}>
                        {channelIcons[ct.value] || '📡'} {ct.label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            )}
            {selectedType && (
              <>
                <Separator />
                <div className="space-y-3">
                  <Label className="text-xs text-muted-foreground">渠道配置</Label>
                  {selectedType.configFields.map(field => (
                    <div key={field.key} className="space-y-1">
                      <Label className="text-xs">{field.label}{field.required && <span className="text-destructive"> *</span>}</Label>
                      <Input
                        value={form.config[field.key] || ''}
                        onChange={e => setForm({
                          ...form,
                          config: { ...form.config, [field.key]: e.target.value },
                        })}
                        placeholder={field.placeholder}
                        type={field.key.toLowerCase().includes('secret') || field.key.toLowerCase().includes('password') || field.key.toLowerCase().includes('pass') || field.key.toLowerCase().includes('token') || field.key.toLowerCase().includes('key') ? 'password' : 'text'}
                      />
                    </div>
                  ))}
                </div>
              </>
            )}
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setShowDialog(false)}>取消</Button>
            <Button onClick={saveChannel}>保存</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  )
}
