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
    models: ['deepseek-chat', 'deepseek-reasoner'],
  },
  openrouter: {
    name: 'OpenRouter',
    baseURL: 'https://openrouter.ai/api/v1',
    apiUrl: 'https://openrouter.ai/keys',
    models: ['deepseek/deepseek-chat'],
  },
  siliconflow: {
    name: '硅基流动',
    baseURL: 'https://api.siliconflow.cn/v1',
    apiUrl: 'https://cloud.siliconflow.cn/account/ak',
    models: ['deepseek-ai/DeepSeek-V3'],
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
