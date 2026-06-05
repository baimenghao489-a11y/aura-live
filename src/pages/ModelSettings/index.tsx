import { CheckCircle2Icon, DownloadIcon, EyeIcon, EyeOffIcon, Loader2Icon, SaveIcon, XCircleIcon } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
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

interface SceneConfig {
  type: string
  label: string
  desc: string
  defaultProvider: string
  defaultModel: string
}

const SCENES: SceneConfig[] = [
  {
    type: 'chat',
    label: 'AI助手对话 & 复盘',
    desc: '用于 AI 对话、直播复盘报告生成的 LLM 模型',
    defaultProvider: 'deepseek',
    defaultModel: 'deepseek-v4-flash',
  },
  {
    type: 'autoReply',
    label: '自动回复 AI',
    desc: '用于直播评论 AI 自动回复的模型',
    defaultProvider: 'deepseek',
    defaultModel: 'deepseek-v4-flash',
  },
  {
    type: 'vision',
    label: '视觉分析',
    desc: '用于分析直播画面帧（场景识别、情绪判断等），推荐豆包 Vision',
    defaultProvider: 'volcengine',
    defaultModel: 'doubao-vision-pro-32k',
  },
  {
    type: 'asr',
    label: '语音识别（ASR）',
    desc: '用于将直播音频转为文字，支持本地 Whisper 或云端 API',
    defaultProvider: 'custom',
    defaultModel: 'whisper-1',
  },
]

interface SceneState {
  config: ModelConfig
  apiKey: string
  showKey: boolean
  saving: boolean
  loaded: boolean
  // ASR
  asrLocalMode?: boolean
  asrLocalModelSize?: string
  ffmpegStatus?: { installed: boolean; version: string | null; path: string } | null
  ffmpegChecking?: boolean
  ffmpegDownloading?: boolean
  ffmpegProgress?: number
  ffmpegProgressStatus?: string
}

export default function ModelSettingsPage() {
  const { toast } = useToast()
  const dynamicProviders = useProviders()
  const initRef = useRef(false)
  const [state, setState] = useState<Record<string, SceneState>>({})

  const providerList = Object.entries(dynamicProviders).map(([key, val]) => ({
    key,
    name: val.name,
    models: val.models,
  }))

  useIpcListener(IPC_CHANNELS.ffmpeg.downloadProgress, (progress: { percent: number; status: string; error?: string }) => {
    setState(prev => ({
      ...prev,
      asr: {
        ...prev.asr,
        ffmpegProgress: progress.percent,
        ffmpegProgressStatus: progress.status,
        ffmpegDownloading: progress.status !== 'done' && progress.status !== 'failed',
      },
    }))
    if (progress.status === 'done' || progress.status === 'failed') {
      checkFfmpeg()
    }
  })

  async function checkFfmpeg() {
    setState(prev => ({ ...prev, asr: { ...prev.asr, ffmpegChecking: true } }))
    try {
      const status = await window.ipcRenderer.invoke(IPC_CHANNELS.ffmpeg.checkStatus)
      setState(prev => ({ ...prev, asr: { ...prev.asr, ffmpegStatus: status, ffmpegChecking: false } }))
    } catch {
      setState(prev => ({ ...prev, asr: { ...prev.asr, ffmpegStatus: { installed: false, version: null, path: '' }, ffmpegChecking: false } }))
    }
  }

  async function downloadFfmpeg() {
    setState(prev => ({ ...prev, asr: { ...prev.asr, ffmpegDownloading: true, ffmpegProgress: 0, ffmpegProgressStatus: 'downloading' } }))
    try {
      await window.ipcRenderer.invoke(IPC_CHANNELS.ffmpeg.downloadAndInstall)
    } catch {
      setState(prev => ({ ...prev, asr: { ...prev.asr, ffmpegDownloading: false, ffmpegProgressStatus: 'failed' } }))
    }
  }

  useEffect(() => {
    if (initRef.current) return
    initRef.current = true
    for (const s of SCENES) loadConfig(s.type)
  }, [])

  async function loadConfig(type: string) {
    try {
      const saved: ModelConfig | null = await window.ipcRenderer.invoke(IPC_CHANNELS.aiProvider.getConfigByType, type)
      if (saved) {
        const base: SceneState = { config: saved, apiKey: '', showKey: false, saving: false, loaded: true }
        if (type === 'asr') {
          const isLocal = saved.provider === 'custom' || !saved.baseUrl
          base.asrLocalMode = isLocal
          base.asrLocalModelSize = LOCAL_ASR_MODELS.some(m => m.value === saved.model) ? saved.model : 'small'
          setTimeout(() => checkFfmpeg(), 0)
        }
        setState(prev => ({ ...prev, [type]: base }))
      } else {
        const scene = SCENES.find(s => s.type === type)!
        const base: SceneState = {
          config: { type, provider: scene.defaultProvider, model: scene.defaultModel, apiKeyEncrypted: '', baseUrl: type === 'vision' ? 'https://ark.cn-beijing.volces.com/api/v3' : '' },
          apiKey: '', showKey: false, saving: false, loaded: true,
        }
        if (type === 'asr') {
          base.asrLocalMode = true
          base.asrLocalModelSize = 'small'
          setTimeout(() => checkFfmpeg(), 0)
        }
        setState(prev => ({ ...prev, [type]: base }))
      }
    } catch {
      const scene = SCENES.find(s => s.type === type)!
      setState(prev => ({ ...prev, [type]: { config: { type, provider: scene.defaultProvider, model: scene.defaultModel, apiKeyEncrypted: '', baseUrl: '' }, apiKey: '', showKey: false, saving: false, loaded: true, asrLocalMode: type === 'asr', asrLocalModelSize: 'small' } }))
    }
  }

  function patch(type: string, partial: Partial<ModelConfig>) {
    setState(prev => {
      const s = prev[type]
      if (!s) return prev
      return { ...prev, [type]: { ...s, config: { ...s.config, ...partial } } }
    })
  }

  async function handleSave(type: string) {
    const s = state[type]
    if (!s) return
    setState(prev => ({ ...prev, [type]: { ...prev[type], saving: true } }))
    try {
      let provider = s.config.provider
      let model = s.config.model
      let baseUrl = s.config.baseUrl
      let apiKey = s.apiKey || s.config.apiKeyEncrypted
      if (type === 'asr' && s.asrLocalMode) {
        provider = 'custom'
        model = s.asrLocalModelSize || 'small'
        baseUrl = ''
        apiKey = ''
      }
      await window.ipcRenderer.invoke(IPC_CHANNELS.aiProvider.upsertConfig, { type, provider, model, apiKey, baseUrl, systemPrompt: null, isDefault: true })
      toast.success(`${SCENES.find(sc => sc.type === type)?.label || type} 配置已保存`)
      loadConfig(type)
    } catch (err) {
      toast.error(`保存失败: ${err instanceof Error ? err.message : String(err)}`)
    }
  }

  const isCustom = (type: string) => state[type]?.config.provider === 'custom'
  const isVolcengine = (type: string) => state[type]?.config.provider === 'volcengine'
  const currentModels = (type: string) => providerList.find(p => p.key === state[type]?.config.provider)?.models || []

  return (
    <div className="container py-8">
      <div className="mb-8">
        <h1 className="text-2xl font-bold tracking-tight">模型配置</h1>
        <p className="text-sm text-muted-foreground mt-1">统一管理所有 AI 模型配置。每个场景独立配置，互不影响。</p>
      </div>

      <div className="grid gap-6 md:grid-cols-2">
        {SCENES.map(scene => {
          const s = state[scene.type]
          const isAsr = scene.type === 'asr'
          const isLocalAsr = isAsr && s?.asrLocalMode

          if (!s?.loaded) {
            return (
              <Card key={scene.type}>
                <CardContent className="flex items-center justify-center py-12">
                  <Loader2Icon className="h-5 w-5 animate-spin text-muted-foreground" />
                </CardContent>
              </Card>
            )
          }

          return (
            <Card key={scene.type}>
              <CardHeader className="pb-4">
                <div className="flex items-start justify-between">
                  <div>
                    <CardTitle className="text-base">{scene.label}</CardTitle>
                    <CardDescription className="mt-1">{scene.desc}</CardDescription>
                  </div>
                  <Badge
                    variant={s.config.apiKeyEncrypted ? 'default' : (isLocalAsr ? 'default' : 'outline')}
                    className={`shrink-0 ${!s.config.apiKeyEncrypted && !isLocalAsr ? 'text-muted-foreground' : ''}`}
                  >
                    {isLocalAsr ? '本地模式' : (s.config.apiKeyEncrypted ? '已配置' : '未配置')}
                  </Badge>
                </div>
              </CardHeader>
              <CardContent className="space-y-4">
                {/* ASR 运行模式切换（仅 ASR） */}
                {isAsr && (
                  <div className="flex items-center gap-4 pb-2 border-b">
                    <Label className="text-sm text-muted-foreground shrink-0">运行模式</Label>
                    <RadioGroup
                      value={s.asrLocalMode ? 'local' : 'api'}
                      onValueChange={v => {
                        const isLocal = v === 'local'
                        setState(prev => ({
                          ...prev,
                          asr: {
                            ...prev.asr,
                            asrLocalMode: isLocal,
                            config: {
                              ...prev.asr.config,
                              provider: isLocal ? 'custom' : prev.asr.config.provider,
                              model: isLocal ? prev.asr.asrLocalModelSize || 'small' : prev.asr.config.model,
                              apiKeyEncrypted: isLocal ? '' : prev.asr.config.apiKeyEncrypted,
                              baseUrl: isLocal ? '' : prev.asr.config.baseUrl,
                            },
                          },
                        }))
                      }}
                      className="flex gap-4"
                    >
                      <div className="flex items-center space-x-2">
                        <RadioGroupItem value="local" id={`${scene.type}-local`} />
                        <Label htmlFor={`${scene.type}-local`} className="text-sm font-normal cursor-pointer">本地 Whisper</Label>
                      </div>
                      <div className="flex items-center space-x-2">
                        <RadioGroupItem value="api" id={`${scene.type}-api`} />
                        <Label htmlFor={`${scene.type}-api`} className="text-sm font-normal cursor-pointer">云端 API</Label>
                      </div>
                    </RadioGroup>
                  </div>
                )}

                {/* 提供商 */}
                <div className="space-y-1.5">
                  <Label className="text-sm text-muted-foreground">提供商</Label>
                  {isLocalAsr ? (
                    <div className="text-sm font-medium py-1.5">本地 Whisper (faster-whisper)</div>
                  ) : (
                    <Select
                      value={s.config.provider}
                      onValueChange={v => patch(scene.type, { provider: v, model: providerList.find(p => p.key === v)?.models[0] || '' })}
                    >
                      <SelectTrigger>
                        <SelectValue placeholder="选择提供商" />
                      </SelectTrigger>
                      <SelectContent>
                        {providerList.map(p => (
                          <SelectItem key={p.key} value={p.key}>{p.name}</SelectItem>
                        ))}
                        {!isAsr && <SelectItem value="custom">自定义 API</SelectItem>}
                      </SelectContent>
                    </Select>
                  )}
                </div>

                {/* 模型 */}
                <div className="space-y-1.5">
                  <Label className="text-sm text-muted-foreground">模型</Label>
                  {isLocalAsr ? (
                    <Select
                      value={s.asrLocalModelSize || 'small'}
                      onValueChange={v => setState(prev => ({ ...prev, asr: { ...prev.asr, asrLocalModelSize: v } }))}
                    >
                      <SelectTrigger>
                        <SelectValue placeholder="选择模型大小" />
                      </SelectTrigger>
                      <SelectContent>
                        {LOCAL_ASR_MODELS.map(m => (
                          <SelectItem key={m.value} value={m.value}>{m.label}</SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  ) : isCustom(scene.type) || isVolcengine(scene.type) ? (
                    <Input
                      value={s.config.model}
                      onChange={e => patch(scene.type, { model: e.target.value })}
                      placeholder={isVolcengine(scene.type) ? 'ep-xxxx' : '模型名称'}
                      className="font-mono"
                    />
                  ) : (
                    <Select value={s.config.model} onValueChange={v => patch(scene.type, { model: v })}>
                      <SelectTrigger>
                        <SelectValue placeholder="选择模型" />
                      </SelectTrigger>
                      <SelectContent>
                        {currentModels(scene.type).map(m => (
                          <SelectItem key={m} value={m} className="font-mono">{m}</SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  )}
                </div>

                {/* API Key */}
                {!isLocalAsr && (
                  <div className="space-y-1.5">
                    <Label className="text-sm text-muted-foreground">API Key</Label>
                    <div className="relative">
                      <Input
                        type={s.showKey ? 'text' : 'password'}
                        value={s.apiKey}
                        onChange={e => setState(prev => ({ ...prev, [scene.type]: { ...prev[scene.type], apiKey: e.target.value } }))}
                        placeholder={s.config.apiKeyEncrypted ? '已保存，留空不变' : '输入 API Key'}
                        className="pr-9 font-mono"
                      />
                      <Button variant="ghost" size="icon" className="absolute right-0 top-0 h-9 w-9" onClick={() => setState(prev => ({ ...prev, [scene.type]: { ...prev[scene.type], showKey: !prev[scene.type].showKey } }))}>
                        {s.showKey ? <EyeOffIcon className="h-4 w-4" /> : <EyeIcon className="h-4 w-4" />}
                      </Button>
                    </div>
                  </div>
                )}

                {/* API 地址 */}
                {!isLocalAsr && (
                  <div className="space-y-1.5">
                    <Label className="text-sm text-muted-foreground">API 地址</Label>
                    <Input
                      value={s.config.baseUrl || ''}
                      onChange={e => patch(scene.type, { baseUrl: e.target.value || null })}
                      placeholder={scene.type === 'vision' ? 'https://ark.cn-beijing.volces.com/api/v3' : '留空使用默认地址'}
                      className="font-mono"
                    />
                  </div>
                )}

                {/* ASR 本地额外配置 */}
                {isAsr && s.asrLocalMode && (
                  <div className="border rounded-md p-4 space-y-3 bg-muted/30">
                    <div className="flex items-center justify-between">
                      <span className="text-sm font-medium">FFmpeg</span>
                      {s.ffmpegChecking ? (
                        <Loader2Icon className="h-4 w-4 animate-spin text-muted-foreground" />
                      ) : s.ffmpegStatus?.installed ? (
                        <Badge variant="outline" className="text-green-500 border-green-500/50 bg-green-500/5 gap-1">
                          <CheckCircle2Icon className="h-3 w-3" />
                          已安装 {s.ffmpegStatus.version ? `v${s.ffmpegStatus.version}` : ''}
                        </Badge>
                      ) : (
                        <Badge variant="outline" className="text-red-500 border-red-500/50 bg-red-500/5 gap-1">
                          <XCircleIcon className="h-3 w-3" />
                          未安装
                        </Badge>
                      )}
                    </div>
                    <p className="text-xs text-muted-foreground">视频处理引擎，本地 Whisper 必需</p>
                    {!s.ffmpegStatus?.installed && !s.ffmpegDownloading && (
                      <div className="flex items-center gap-2 flex-wrap">
                        <Button variant="outline" size="sm" onClick={downloadFfmpeg} className="gap-1.5">
                          <DownloadIcon className="h-4 w-4" />
                          下载安装
                        </Button>
                        <span className="text-xs text-muted-foreground">或手动放入 <code className="bg-muted px-1 rounded">userData/ffmpeg/</code></span>
                      </div>
                    )}
                    {s.ffmpegDownloading && (
                      <div className="space-y-1.5">
                        <div className="flex items-center gap-2 text-xs text-muted-foreground">
                          <Loader2Icon className="h-3.5 w-3.5 animate-spin" />
                          {s.ffmpegProgressStatus === 'downloading' && `下载中... ${s.ffmpegProgress}%`}
                          {s.ffmpegProgressStatus === 'extracting' && '解压安装中...'}
                        </div>
                        <Progress value={s.ffmpegProgress || 0} className="h-1.5" />
                      </div>
                    )}
                  </div>
                )}

                {/* 保存按钮 */}
                <Button className="w-full gap-1.5" onClick={() => handleSave(scene.type)} disabled={s.saving}>
                  {s.saving ? <Loader2Icon className="h-4 w-4 animate-spin" /> : <SaveIcon className="h-4 w-4" />}
                  {s.saving ? '保存中...' : '保存配置'}
                </Button>
              </CardContent>
            </Card>
          )
        })}
      </div>
    </div>
  )
}
