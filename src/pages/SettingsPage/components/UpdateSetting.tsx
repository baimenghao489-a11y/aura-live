import { RefreshCw } from 'lucide-react'
import { useState } from 'react'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Label } from '@/components/ui/label'
import { Separator } from '@/components/ui/separator'
import { Switch } from '@/components/ui/switch'
import { useUpdateConfigStore, useUpdateStore } from '@/hooks/useUpdate'

const CURRENT_VERSION = '1.0.0'

export function UpdateSetting() {
  const { enableAutoCheckUpdate, setEnableAutoCheckUpdate } = useUpdateConfigStore()
  const updateStatus = useUpdateStore.use.status()
  const checkUpdateManually = useUpdateStore.use.checkUpdateManually()
  const [isUpToDate, setIsUpToDate] = useState(false)

  const checkUpdate = async () => {
    const result = await checkUpdateManually()
    if (result) {
      setIsUpToDate(result.upToDate)
    }
  }

  return (
    <Card id="update-section">
      <CardHeader>
        <CardTitle>软件更新</CardTitle>
        <CardDescription>检查并安装最新版本的应用程序</CardDescription>
      </CardHeader>
      <CardContent className="space-y-6">
        <div className="flex items-center justify-between">
          <div className="space-y-1">
            <Label>有新版本时弹窗提示</Label>
            <p className="text-sm text-muted-foreground">弹窗显示新版本更新了什么内容</p>
          </div>
          <Switch checked={enableAutoCheckUpdate} onCheckedChange={setEnableAutoCheckUpdate} />
        </div>

        <Separator />

        <div className="flex items-center justify-between">
          <div className="space-y-1">
            <Label>手动检查更新</Label>
            <p className="text-sm text-muted-foreground">连接更新服务器检测新版本</p>
          </div>
          <Button
            variant="outline"
            size="sm"
            disabled={updateStatus === 'checking'}
            onClick={checkUpdate}
          >
            {updateStatus === 'checking' ? (
              <>
                <RefreshCw className="mr-2 h-4 w-4 animate-spin" />
                检查中
              </>
            ) : (
              <>
                <RefreshCw className="mr-2 h-4 w-4" />
                {isUpToDate ? '已是最新版本' : '检查更新'}
              </>
            )}
          </Button>
        </div>

        <Separator />

        <div className="flex items-center justify-between">
          <div className="space-y-1">
            <h4 className="text-sm font-medium leading-none">当前版本</h4>
            <p className="text-sm text-muted-foreground">{CURRENT_VERSION}</p>
          </div>
        </div>
      </CardContent>
    </Card>
  )
}
