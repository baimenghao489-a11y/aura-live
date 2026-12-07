import { CheckCircle2Icon, DownloadIcon, EyeIcon, EyeOffIcon, Loader2Icon, SaveIcon, XCircleIcon } from 'lucide-react'
import { useEffect, useState } from 'react'
import { IPC_CHANNELS } from 'shared/ipcChannels'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Progress } from '@/components/ui/progress'
import { RadioGroup, RadioGroupItem } from '@/components/ui/radio-group'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { useIpcListener } from '@/hooks/useIpc'
import { useProviders } from '@/hooks/useProviders'
import { useToast } from '@/hooks/useToast'

interface ModelConfig {
  type: string
  provider: string
  model: string
  apiKeyEncrypted: string
  baseUrl: string | null
}

const LOCAL_ASR_MODELS = [
  { value: 'tiny', label: 'Tiny（最快，最低准确）' },
  { value: 'base', label: 'Base（快速）' },
  { value: 'small', label: 'Small（推荐，平衡速度和准确）' },
  { value: 'medium', label: 'Medium（较慢，更准确）' },
  { value: 'large', label: 'Large（最慢，最准确）' },
]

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
  const [asrLocalMode, setAsrLocalMode] = useState(true)
  const [asrLocalModelSize, setAsrLocalModelSize] = useState('small')
  const [ffmpegStatus, setFfmpegStatus] = useState<{ installed: boolean; version: string | null; path: string } | null>(null)
  const [ffmpegChecking, setFfmpegChecking] = useState(false)
  const [ffmpegDownloading, setFfmpegDownloading] = useState(false)
  const [ffmpegProgress, setFfmpegProgress] = useState(0)
  const [ffmpegProgressStatus, setFfmpegProgressStatus] = useState('')

  useEffect(() => {
    loadConfig()
  }, [])

  useEffect(() => {
    if (typeInfo.type === 'asr') {
      checkFfmpegStatus()
    }
  }, [typeInfo.type])

  useIpcListener(IPC_CHANNELS.ffmpeg.downloadProgress, (progress: { percent: number; status: string; error?: string }) => {
    setFfmpegProgress(progress.percent)
    setFfmpegProgressStatus(progress.status)
    if (progress.status === 'done') {
      setFfmpegDownloading(false)
      checkFfmpegStatus()
    }
    if (progress.status === 'failed') {
      setFfmpegDownloading(false)
    }
  })

  async function checkFfmpegStatus() {
    setFfmpegChecking(true)
    try {
      const status = await window.ipcRenderer.invoke(IPC_CHANNELS.ffmpeg.checkStatus)
      setFfmpegStatus(status)
    } catch {
      setFfmpegStatus({ installed: false, version: null, path: '' })
    }
    setFfmpegChecking(false)
  }

  async function handleDownloadFfmpeg() {
    setFfmpegDownloading(true)
    setFfmpegProgress(0)
    setFfmpegProgressStatus('downloading')
    try {
      await window.ipcRenderer.invoke(IPC_CHANNELS.ffmpeg.downloadAndInstall)
    } catch {
      setFfmpegDownloading(false)
      setFfmpegProgressStatus('failed')
    }
  }

  async function loadConfig() {
    setLoading(true)
    try {
      const saved: ModelConfig | null = await window.ipcRenderer.invoke(
        IPC_CHANNELS.aiProvider.getConfigByType,
        typeInfo.type,
      )
      if (saved) {
        setConfig(saved)
        setApiKey('')
        if (typeInfo.type === 'asr') {
          const isLocal = saved.provider === 'custom' || !saved.baseUrl
          setAsrLocalMode(isLocal)
          if (isLocal) {
            setAsrLocalModelSize(LOCAL_ASR_MODELS.some(m => m.value === saved.model) ? saved.model : 'small')
          }
        }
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
      let saveProvider = config.provider
      let saveModel = config.model
      let saveBaseUrl = config.baseUrl
      let saveApiKey = apiKey || config.apiKeyEncrypted

      if (typeInfo.type === 'asr') {
        if (asrLocalMode) {
          saveProvider = 'custom'
          saveModel = asrLocalModelSize
          saveBaseUrl = ''
          saveApiKey = ''
        } else if (!apiKey && !config.apiKeyEncrypted) {
          toast.error('API 模式需要填写 API Key')
          setSaving(false)
          return
        }
      }

      await window.ipcRenderer.invoke(IPC_CHANNELS.aiProvider.upsertConfig, {
        type: config.type,
        provider: saveProvider,
        model: saveModel,
        apiKey: saveApiKey,
        baseUrl: saveBaseUrl,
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

  const dynamicProviders = useProviders()

  const providerList = Object.entries(dynamicProviders).map(([key, val]) => ({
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
        {typeInfo.type === 'asr' ? (
          <>
            <div className="space-y-3">
              <Label>运行模式</Label>
              <RadioGroup
                value={asrLocalMode ? 'local' : 'api'}
                onValueChange={v => setAsrLocalMode(v === 'local')}
                className="flex gap-4"
              >
                <div className="flex items-center space-x-2">
                  <RadioGroupItem value="local" id="asr-local" />
                  <Label htmlFor="asr-local" className="text-sm font-normal">本地 Whisper (faster-whisper)</Label>
                </div>
                <div className="flex items-center space-x-2">
                  <RadioGroupItem value="api" id="asr-api" />
                  <Label htmlFor="asr-api" className="text-sm font-normal">云端 API</Label>
                </div>
              </RadioGroup>
            </div>

            {asrLocalMode ? (
              <>
                <div className="space-y-2">
                  <Label>本地模型大小</Label>
                  <Select value={asrLocalModelSize} onValueChange={setAsrLocalModelSize}>
                    <SelectTrigger>
                      <SelectValue placeholder="选择模型大小" />
                    </SelectTrigger>
                    <SelectContent>
                      {LOCAL_ASR_MODELS.map(m => (
                        <SelectItem key={m.value} value={m.value}>{m.label}</SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                  <p className="text-xs text-muted-foreground mt-1">
                    需要先安装 faster-whisper：<code className="bg-muted px-1 rounded">pip install faster-whisper</code>，模型首次运行时会自动下载
                  </p>
                </div>

                <div className="border-t pt-4 space-y-3">
                  <div className="flex items-center justify-between">
                    <Label className="text-sm font-medium">FFmpeg（视频处理引擎）</Label>
                    {ffmpegChecking ? (
                      <Loader2Icon className="h-4 w-4 animate-spin text-muted-foreground" />
                    ) : ffmpegStatus?.installed ? (
                      <Badge variant="outline" className="text-green-500 border-green-500/50 bg-green-500/5 text-xs gap-1">
                        <CheckCircle2Icon className="h-3 w-3" />
                        已安装 {ffmpegStatus.version ? `v${ffmpegStatus.version}` : ''}
                      </Badge>
                    ) : (
                      <Badge variant="outline" className="text-red-500 border-red-500/50 bg-red-500/5 text-xs gap-1">
                        <XCircleIcon className="h-3 w-3" />
                        未安装
                      </Badge>
                    )}
                  </div>
                  <p className="text-xs text-muted-foreground">
                    FFmpeg 用于视频分析时提取音频和截取画面，是本地 Whisper 和视频拉片分析的必需组件
                  </p>
                  {!ffmpegStatus?.installed && !ffmpegDownloading && (
                    <Button variant="outline" size="sm" onClick={handleDownloadFfmpeg} className="gap-1.5">
                      <DownloadIcon className="h-4 w-4" />
                      下载并安装 FFmpeg
                    </Button>
                  )}
                  {!ffmpegStatus?.installed && !ffmpegDownloading && (
                    <p className="text-xs text-muted-foreground">
                      也可手动下载 ffmpeg.exe 和 ffprobe.exe 放入目录：
                      <code className="bg-muted px-1 rounded text-[11px] break-all">userData/ffmpeg/</code>
                    </p>
                  )}
                  {ffmpegDownloading && (
                    <div className="space-y-2">
                      <div className="flex items-center gap-2 text-xs text-muted-foreground">
                        <Loader2Icon className="h-3.5 w-3.5 animate-spin" />
                        {ffmpegProgressStatus === 'downloading' && `正在下载 FFmpeg... ${ffmpegProgress}%`}
                        {ffmpegProgressStatus === 'extracting' && '正在解压安装...'}
                      </div>
                      <Progress value={ffmpegProgress} className="h-1.5" />
                    </div>
                  )}
                </div>
              </>
            ) : (
              <>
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
                      </SelectContent>
                    </Select>
                  </div>

                  <div className="space-y-2">
                    <Label>模型名称</Label>
                    <Input
                      value={config?.model || ''}
                      onChange={e => setConfig(prev => prev ? { ...prev, model: e.target.value } : null)}
                      placeholder="如 whisper-1"
                      className="font-mono"
                    />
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
                    placeholder="留空使用默认地址"
                    className="font-mono text-sm"
                  />
                </div>
              </>
            )}
          </>
        ) : (
          <>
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
          </>
        )}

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
