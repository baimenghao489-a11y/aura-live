import { useEffect } from 'react'
import { IPC_CHANNELS } from 'shared/ipcChannels'
import { create } from 'zustand'
import { createSelectors } from '@/utils/zustand'

interface ProvidersState {
  providers: Record<string, ProviderInfo>
  loaded: boolean
}

const BUILTIN_PROVIDERS: Record<string, ProviderInfo> = {
  deepseek: {
    name: 'DeepSeek',
    baseURL: 'https://api.deepseek.com',
    apiUrl: 'https://platform.deepseek.com/api_keys',
    models: ['deepseek-v4-flash', 'deepseek-v4-pro'],
  },
  openrouter: {
    name: 'OpenRouter',
    baseURL: 'https://openrouter.ai/api/v1',
    apiUrl: 'https://openrouter.ai/keys',
    models: [
      'deepseek/deepseek-v4-pro',
      'deepseek/deepseek-v4-flash',
      'nex-agi/deepseek-v3.1-nex-n1',
      'deepseek/deepseek-v3.2',
      'deepseek/deepseek-v3.2-exp',
      'deepseek/deepseek-v3.1-terminus',
      'deepseek/deepseek-chat-v3.1',
      'deepseek/deepseek-r1-0528',
      'deepseek/deepseek-chat-v3-0324',
      'deepseek/deepseek-r1-distill-qwen-32b',
      'deepseek/deepseek-r1-distill-llama-70b',
      'deepseek/deepseek-r1',
      'deepseek/deepseek-chat',
    ],
  },
  siliconflow: {
    name: '硅基流动',
    baseURL: 'https://api.siliconflow.cn/v1',
    apiUrl: 'https://cloud.siliconflow.cn/account/ak',
    models: [
      'deepseek-ai/DeepSeek-V4-Pro',
      'deepseek-ai/DeepSeek-V4-Flash',
      'deepseek-ai/DeepSeek-V3.2',
      'Pro/deepseek-ai/DeepSeek-V3.2',
      'deepseek-ai/DeepSeek-V3.1-Terminus',
      'Pro/deepseek-ai/DeepSeek-V3.1-Terminus',
      'deepseek-ai/DeepSeek-R1',
      'Pro/deepseek-ai/DeepSeek-R1',
      'deepseek-ai/DeepSeek-V3',
      'Pro/deepseek-ai/DeepSeek-V3',
      'deepseek-ai/DeepSeek-OCR',
      'deepseek-ai/DeepSeek-R1-0528-Qwen3-8B',
    ],
  },
  volcengine: {
    name: '火山引擎',
    baseURL: 'https://ark.cn-beijing.volces.com/api/v3/',
    apiUrl: 'https://console.volcengine.com/ark/region:ark+cn-beijing/apiKey',
    models: [],
  },
  custom: { name: '自定义', baseURL: '', apiUrl: '', models: [] },
}

const useProvidersStoreBase = create<ProvidersState>(() => ({
  providers: { ...BUILTIN_PROVIDERS },
  loaded: false,
}))

export const useProvidersStore = createSelectors(useProvidersStoreBase)

export function useProviders(): Record<string, ProviderInfo> {
  const { providers, loaded } = useProvidersStore()
  const store = useProvidersStore

  useEffect(() => {
    if (loaded) return

    window.ipcRenderer.invoke(IPC_CHANNELS.app.getProviders).then(data => {
      if (data) {
        store.setState({ providers: data, loaded: true })
      }
    })
  }, [loaded])

  useEffect(() => {
    const unsubscribe = window.ipcRenderer.on(
      IPC_CHANNELS.app.providersUpdated,
      (data: Record<string, ProviderInfo>) => {
        if (data) {
          store.setState({ providers: data })
        }
      },
    )
    return unsubscribe
  }, [])

  return providers
}
