import { FileEditIcon, Loader2Icon, SaveIcon } from 'lucide-react'
import { useEffect, useState } from 'react'
import { IPC_CHANNELS } from 'shared/ipcChannels'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Textarea } from '@/components/ui/textarea'
import { useToast } from '@/hooks/useToast'

export function ProviderSetting() {
  const { toast } = useToast()
  const [content, setContent] = useState('')
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [editing, setEditing] = useState(false)

  useEffect(() => {
    loadContent()
  }, [])

  async function loadContent() {
    setLoading(true)
    try {
      const data = await window.ipcRenderer.invoke(IPC_CHANNELS.app.getProvidersContent)
      setContent(data)
    } catch {
      toast.error('加载 Provider 配置失败')
    }
    setLoading(false)
  }

  async function handleSave() {
    setSaving(true)
    try {
      // 尝试解析 JSON 以验证合法性
      JSON.parse(content)
      await window.ipcRenderer.invoke(IPC_CHANNELS.app.saveProvidersContent, content)
      toast.success('Provider 配置已保存')
      setEditing(false)
    } catch (err) {
      toast.error(`保存失败: ${err instanceof Error ? err.message : String(err)}`)
    }
    setSaving(false)
  }

  function handleCancel() {
    // 放弃编辑，重新加载
    loadContent()
    setEditing(false)
  }

  return (
    <Card>
      <CardHeader>
        <div className="flex items-center justify-between">
          <div>
            <CardTitle className="text-base flex items-center gap-2">
              <FileEditIcon className="h-4 w-4" />
              Provider 配置（providers.json）
            </CardTitle>
            <CardDescription>
              管理所有 AI 提供商和模型列表。修改后保存即可生效，无需重启应用。
            </CardDescription>
          </div>
          <div className="flex gap-2">
            {!editing ? (
              <Button variant="secondary" size="sm" onClick={() => setEditing(true)}>
                <FileEditIcon className="h-4 w-4 mr-1" />
                编辑
              </Button>
            ) : (
              <>
                <Button
                  variant="default"
                  size="sm"
                  onClick={handleSave}
                  disabled={saving}
                >
                  {saving ? (
                    <Loader2Icon className="h-4 w-4 mr-1 animate-spin" />
                  ) : (
                    <SaveIcon className="h-4 w-4 mr-1" />
                  )}
                  保存
                </Button>
                <Button variant="ghost" size="sm" onClick={handleCancel} disabled={saving}>
                  取消
                </Button>
              </>
            )}
          </div>
        </div>
      </CardHeader>
      <CardContent>
        {loading ? (
          <div className="flex justify-center py-8">
            <Loader2Icon className="h-5 w-5 animate-spin text-muted-foreground" />
          </div>
        ) : (
          <Textarea
            value={content}
            onChange={e => setContent(e.target.value)}
            readOnly={!editing}
            className={`font-mono text-xs leading-relaxed min-h-[400px] ${
              !editing ? 'cursor-default resize-none opacity-80' : ''
            }`}
          />
        )}
        {!editing && !loading && (
          <p className="text-xs text-muted-foreground mt-2">
            点击「编辑」按钮修改配置。修改后保存将立即生效，所有模型下拉选择将同步更新。
          </p>
        )}
      </CardContent>
    </Card>
  )
}
