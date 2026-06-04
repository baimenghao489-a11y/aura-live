import { FileTextIcon, Trash2Icon, Loader2Icon, SaveIcon } from 'lucide-react'
import { useEffect, useState } from 'react'
import { IPC_CHANNELS } from 'shared/ipcChannels'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { useToast } from '@/hooks/useToast'
import { performFullCleanup } from '@/utils/storage'

const DEFAULT_CONFIG: MonitorConfig = {
  liveCheckInterval: 30,
  contentCheckInterval: 3600,
}

export function OtherSetting() {
  const { toast } = useToast()
  const [config, setConfig] = useState<MonitorConfig>(DEFAULT_CONFIG)
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)

  useEffect(() => {
    window.ipcRenderer.invoke(IPC_CHANNELS.app.loadMonitorConfig).then((c: MonitorConfig | null) => {
      if (c) setConfig(c)
    }).finally(() => setLoading(false))
  }, [])

  const handleSave = async () => {
    setSaving(true)
    try {
      await window.ipcRenderer.invoke(IPC_CHANNELS.app.saveMonitorConfig, config)
      toast.success('监控间隔配置已保存，下次开播/检测生效')
    } catch (err: any) {
      toast.error(`保存失败: ${err.message}`)
    }
    setSaving(false)
  }

  const handleOpenLogFolder = async () => {
    await window.ipcRenderer.invoke(IPC_CHANNELS.app.openLogFolder)
  }

  const handleCleanupStorage = () => {
    try {
      const cleanedCount = performFullCleanup()
      if (cleanedCount === 0) {
        toast.success('没有发现无效数据')
      } else {
        toast.success(`清理完成，共清理了 ${cleanedCount} 条无效数据`)
      }
    } catch (error) {
      console.error('Storage cleanup failed:', error)
      toast.error(`清理失败:${error}`)
    }
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle>其他设置</CardTitle>
        <CardDescription>更多功能与工具</CardDescription>
      </CardHeader>
      <CardContent className="space-y-6">
        {/* 监控间隔配置 */}
        <div className="space-y-4 pb-6 border-b">
          <div>
            <h4 className="text-sm font-medium leading-none">监控检测间隔</h4>
            <p className="text-sm text-muted-foreground mt-1">控制监控频率，保存后对新建的监控目标生效</p>
          </div>

          {loading ? (
            <div className="flex items-center gap-2 text-sm text-muted-foreground">
              <Loader2Icon className="h-4 w-4 animate-spin" />
              加载配置中...
            </div>
          ) : (
            <div className="space-y-4">
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div className="space-y-2">
                  <Label htmlFor="liveInterval">直播监控检测间隔（秒）</Label>
                  <div className="flex items-center gap-2">
                    <Input
                      id="liveInterval"
                      type="number"
                      min={5}
                      max={600}
                      value={config.liveCheckInterval}
                      onChange={e => setConfig(c => ({ ...c, liveCheckInterval: Math.max(5, Math.min(600, parseInt(e.target.value) || 30)) }))}
                    />
                    <span className="text-xs text-muted-foreground shrink-0 whitespace-nowrap">
                      {config.liveCheckInterval < 60
                        ? `每 ${config.liveCheckInterval} 秒`
                        : `每 ${Math.round(config.liveCheckInterval / 60)} 分钟`}
                    </span>
                  </div>
                  <p className="text-xs text-muted-foreground">建议 15~60 秒，越短检测越及时但增加请求</p>
                </div>
                <div className="space-y-2">
                  <Label htmlFor="contentInterval">内容监测检测间隔（秒）</Label>
                  <div className="flex items-center gap-2">
                    <Input
                      id="contentInterval"
                      type="number"
                      min={60}
                      max={86400}
                      value={config.contentCheckInterval}
                      onChange={e => setConfig(c => ({ ...c, contentCheckInterval: Math.max(60, Math.min(86400, parseInt(e.target.value) || 3600)) }))}
                    />
                    <span className="text-xs text-muted-foreground shrink-0 whitespace-nowrap">
                      {config.contentCheckInterval < 3600
                        ? `每 ${Math.round(config.contentCheckInterval / 60)} 分钟`
                        : `每 ${Math.round(config.contentCheckInterval / 3600)} 小时`}
                    </span>
                  </div>
                  <p className="text-xs text-muted-foreground">建议 1800~7200 秒，博主通常不会频繁更新</p>
                </div>
              </div>
              <Button size="sm" onClick={handleSave} disabled={saving}>
                {saving && <Loader2Icon className="h-4 w-4 mr-1.5 animate-spin" />}
                <SaveIcon className="h-4 w-4 mr-1.5" />
                保存间隔配置
              </Button>
            </div>
          )}
        </div>

        {/* 运行日志 */}
        <div className="flex items-center justify-between">
          <div className="space-y-1">
            <h4 className="text-sm font-medium leading-none">运行日志</h4>
            <p className="text-sm text-muted-foreground">查看程序运行日志文件 main.log</p>
          </div>
          <Button variant="outline" size="sm" className="gap-2" onClick={handleOpenLogFolder}>
            <FileTextIcon className="h-4 w-4" />
            打开日志文件夹
          </Button>
        </div>

        {/* 清理无效数据 */}
        <div className="flex items-center justify-between">
          <div className="space-y-1">
            <h4 className="text-sm font-medium leading-none">清理无效数据</h4>
            <p className="text-sm text-muted-foreground">清理废弃的存储数据和孤立的账号数据</p>
          </div>
          <Button variant="outline" size="sm" className="gap-2" onClick={handleCleanupStorage}>
            <Trash2Icon className="h-4 w-4" />
            清理无效数据
          </Button>
        </div>
      </CardContent>
    </Card>
  )
}
