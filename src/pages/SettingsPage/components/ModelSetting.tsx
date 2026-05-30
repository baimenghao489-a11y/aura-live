import { EyeIcon, EyeOffIcon, Loader2Icon, SaveIcon } from 'lucide-react'
import { useEffect, useState } from 'react'
import { IPC_CHANNELS } from 'shared/ipcChannels'
import { providers } from 'shared/providers'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { useToast } from '@/hooks/useToast'

interface ModelConfig {
  type: string
  provider: string
  model: string
  apiKeyEncrypted: string
  baseUrl: string | null
}

const MODEL_TYPES = [
  {
    type: 'chat',
    label: '🤖 聊天&复盘模型',
    desc: '用于 AI 对话、直播复盘报告生成的 LLM 模型',
    defaultProvider: 'deepseek',
    defaultModel: 'deepseek-chat',
  },
  {
    type: 'vision',
    label: '👁️ 视觉分析模型',
    desc: '用于分析直播画面帧（场景识别、情绪判断等），推荐豆包 Vision',
    defaultProvider: 'volcengine',
    defaultModel: 'doubao-vision-pro-32k',
  },
  {
    type: 'asr',
    label: '🎤 语音识别模型（ASR）',
    desc: '用于将直播音频转为文字，支持本地 Whisper 或云端 API',
    defaultProvider: 'custom',
    defaultModel: 'whisper-1',
  },
]

function ModelCard({ typeInfo }: { typeInfo: typeof MODEL_TYPES[0] }) {
  const { toast } = useToast()
  const [config, setConfig] = useState<ModelConfig | null>(null)
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [showKey, setShowKey] = useState(false)
  const [apiKey, setApiKey] = useState('')

  useEffect(() => {
    loadConfig()
  }, [])

  async function loadConfig() {
    setLoading(true)
    try {
      const saved: ModelConfig | null = await window.ipcRenderer.invoke(
        IPC_CHANNELS.aiProvider.getConfigByType,
        typeInfo.type,
      )
      if (saved) {
        setConfig(saved)
        setApiKey('') // 不回显已加密的 key
      } else {
        setConfig({
          type: typeInfo.type,
          provider: typeInfo.defaultProvider,
          model: typeInfo.defaultModel,
          apiKeyEncrypted: '',
          baseUrl: typeInfo.type === 'vision' ? 'https://ark.cn-beijing.volces.com/api/v3' : '',
        })
      }
    } catch {
      setConfig({
        type: typeInfo.type,
        provider: typeInfo.defaultProvider,
        model: typeInfo.defaultModel,
        apiKeyEncrypted: '',
        baseUrl: '',
      })
    }
    setLoading(false)
  }

  async function handleSave() {
    if (!config) return
    setSaving(true)
    try {
      await window.ipcRenderer.invoke(IPC_CHANNELS.aiProvider.upsertConfig, {
        type: config.type,
        provider: config.provider,
        model: config.model,
        apiKey: apiKey || config.apiKeyEncrypted,
        baseUrl: config.baseUrl,
        systemPrompt: null,
        isDefault: true,
      })
      toast.success(`${typeInfo.label} 配置已保存`)
      setApiKey('')
      loadConfig()
    } catch (err) {
      toast.error(`保存失败: ${err instanceof Error ? err.message : String(err)}`)
    }
    setSaving(false)
  }

  const providerList = Object.entries(providers).map(([key, val]) => ({
    key,
    name: val.name,
    models: val.models,
  }))

  const currentProviderModels = providerList.find(p => p.key === config?.provider)?.models || []
  const isVolcengine = config?.provider === 'volcengine'
  const isCustom = config?.provider === 'custom'

  if (loading) {
    return (
      <Card>
        <CardContent className="py-8 text-center">
          <Loader2Icon className="h-5 w-5 animate-spin mx-auto text-muted-foreground" />
        </CardContent>
      </Card>
    )
  }

  return (
    <Card>
      <CardHeader>
        <div className="flex items-center justify-between">
          <div>
            <CardTitle className="text-base">{typeInfo.label}</CardTitle>
            <CardDescription>{typeInfo.desc}</CardDescription>
          </div>
          <Badge variant={config?.apiKeyEncrypted ? 'default' : 'outline'} className={config?.apiKeyEncrypted ? '' : 'text-muted-foreground'}>
            {config?.apiKeyEncrypted ? '已配置' : '未配置'}
          </Badge>
        </div>
      </CardHeader>
      <CardContent className="space-y-4">
        <div className="grid grid-cols-2 gap-4">
          <div className="space-y-2">
            <Label>API 提供商</Label>
            <Select
              value={config?.provider || ''}
              onValueChange={v => {
                const found = providerList.find(p => p.key === v)
                setConfig(prev => prev ? { ...prev, provider: v, model: found?.models[0] || '' } : null)
              }}
            >
              <SelectTrigger>
                <SelectValue placeholder="选择提供商" />
              </SelectTrigger>
              <SelectContent>
                {providerList.map(p => (
                  <SelectItem key={p.key} value={p.key}>{p.name}</SelectItem>
                ))}
                <SelectItem value="custom">自定义 API</SelectItem>
              </SelectContent>
            </Select>
          </div>

          <div className="space-y-2">
            <Label>{isVolcengine ? '模型/接入点 ID' : '模型名称'}</Label>
            {isCustom ? (
              <Input
                value={config?.model || ''}
                onChange={e => setConfig(prev => prev ? { ...prev, model: e.target.value } : null)}
                placeholder="如 whisper-1"
                className="font-mono"
              />
            ) : isVolcengine ? (
              <Input
                value={config?.model || ''}
                onChange={e => setConfig(prev => prev ? { ...prev, model: e.target.value } : null)}
                placeholder="请输入接入点 ID（ep-xxxx）"
                className="font-mono"
              />
            ) : (
              <Select
                value={config?.model || ''}
                onValueChange={v => setConfig(prev => prev ? { ...prev, model: v } : null)}
              >
                <SelectTrigger>
                  <SelectValue placeholder="选择模型" />
                </SelectTrigger>
                <SelectContent>
                  {currentProviderModels.map(m => (
                    <SelectItem key={m} value={m}>{m}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            )}
          </div>
        </div>

        <div className="space-y-2">
          <Label>API Key</Label>
          <div className="flex gap-2">
            <div className="relative flex-1">
              <Input
                type={showKey ? 'text' : 'password'}
                value={apiKey}
                onChange={e => setApiKey(e.target.value)}
                placeholder={config?.apiKeyEncrypted ? '已保存，留空保持不变' : '请输入 API Key'}
                className="pr-9 font-mono"
              />
              <Button
                variant="ghost"
                size="icon"
                className="absolute right-0 top-0 h-full px-3"
                onClick={() => setShowKey(!showKey)}
              >
                {showKey ? <EyeOffIcon className="h-4 w-4" /> : <EyeIcon className="h-4 w-4" />}
              </Button>
            </div>
          </div>
        </div>

        <div className="space-y-2">
          <Label>API 地址（可选）</Label>
          <Input
            value={config?.baseUrl || ''}
            onChange={e => setConfig(prev => prev ? { ...prev, baseUrl: e.target.value || null } : null)}
            placeholder={typeInfo.type === 'vision' ? 'https://ark.cn-beijing.volces.com/api/v3' : '留空使用默认地址'}
            className="font-mono text-sm"
          />
        </div>

        <div className="flex justify-end">
          <Button onClick={handleSave} disabled={saving}>
            {saving ? <Loader2Icon className="h-4 w-4 mr-1.5 animate-spin" /> : <SaveIcon className="h-4 w-4 mr-1.5" />}
            保存配置
          </Button>
        </div>
      </CardContent>
    </Card>
  )
}

export default function ModelSetting() {
  return (
    <div className="space-y-6">
      <div>
        <h3 className="text-lg font-medium">AI 模型统一管理</h3>
        <p className="text-sm text-muted-foreground mt-1">
          统一管理所有 AI 模型配置。每个场景独立配置，互不影响。
        </p>
      </div>
      {MODEL_TYPES.map(t => (
        <ModelCard key={t.type} typeInfo={t} />
      ))}
    </div>
  )
}
