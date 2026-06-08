import cloneDeep from 'lodash-es/cloneDeep'
import { useEffect } from 'react'
import { IPC_CHANNELS } from 'shared/ipcChannels'
import { providers } from 'shared/providers'
import { create } from 'zustand'
import { persist } from 'zustand/middleware'
import { immer } from 'zustand/middleware/immer'

export type AIProvider = string

type APIKeys = {
  [key in AIProvider]: string
}

export interface ProviderConfig {
  provider: AIProvider
  model: string
  modelPreferences: {
    [key in AIProvider]: string
  }
}

export type AIConfigType = 'chat' | 'autoReply'

interface AIConfig {
  config: ProviderConfig
  apiKeys: APIKeys
  customBaseURL: string
}

interface AIProviderStore {
  chat: AIConfig
  autoReply: AIConfig
  setCustomBaseURL: (type: AIConfigType, url: string) => void
  setConfig: (type: AIConfigType, config: Partial<ProviderConfig>) => void
  setApiKey: (type: AIConfigType, provider: AIProvider, key: string) => void
  syncFromDB: (type: AIConfigType, data: { provider: string; model: string; apiKeyEncrypted: string; baseUrl: string | null }) => void
}

const createDefaultConfig = (): ProviderConfig => {
  const modelPreferences = Object.keys(providers).reduce(
    (acc, provider) => {
      acc[provider] = (providers as Record<string, any>)[provider].models[0] || ''
      return acc
    },
    {} as Record<string, string>,
  )

  return {
    provider: 'deepseek',
    model: providers.deepseek.models[0],
    modelPreferences,
  }
}

const createDefaultApiKeys = (): APIKeys => {
  return Object.keys(providers).reduce(
    (acc, provider) => {
      acc[provider] = ''
      return acc
    },
    {} as Record<string, string>,
  )
}

const createDefaultAIConfig = (): AIConfig => ({
  config: createDefaultConfig(),
  apiKeys: createDefaultApiKeys(),
  customBaseURL: '',
})

export const useAIProviderStore = create<AIProviderStore>()(
  persist(
    immer(set => {
      return {
        chat: createDefaultAIConfig(),
        autoReply: createDefaultAIConfig(),
        setCustomBaseURL: (type, url) => {
          set(state => {
            state[type].customBaseURL = url
          })
        },
        setConfig: (type, config) => {
          set(state => {
            const currentConfig = state[type].config
            if (config.provider) {
              const newModel = config.model || currentConfig.modelPreferences[config.provider]
              state[type].config.provider = config.provider
              state[type].config.model = newModel
              state[type].config.modelPreferences[config.provider] = newModel
            } else if (config.model) {
              state[type].config.model = config.model
              state[type].config.modelPreferences[currentConfig.provider] = config.model
            }
          })
        },
        setApiKey: (type, provider, key) => {
          set(state => {
            if (!state[type].apiKeys) {
              state[type].apiKeys = createDefaultApiKeys()
            }
            state[type].apiKeys[provider] = key
          })
        },
        syncFromDB: (type, data) => {
          set(state => {
            state[type].config.provider = data.provider
            state[type].config.model = data.model
            state[type].config.modelPreferences[data.provider] = data.model
            if (data.baseUrl) {
              state[type].customBaseURL = data.baseUrl
            }
          })
        },
      }
    }),
    {
      name: 'ai-chat-storage',
      partialize: state => ({
        chat: state.chat,
        autoReply: state.autoReply,
      }),
      version: 1,
      migrate: (persistedState: unknown, version: number) => {
        if (version === 0) {
          const oldState = (persistedState as AIConfig) || createDefaultAIConfig()
          const migratedState = {
            chat: cloneDeep(oldState),
            autoReply: cloneDeep(oldState),
          }
          return migratedState
        }

        const state = persistedState as any
        if (state.chat && !state.chat.apiKeys) {
          state.chat.apiKeys = createDefaultApiKeys()
        }
        if (state.autoReply && !state.autoReply.apiKeys) {
          state.autoReply.apiKeys = createDefaultApiKeys()
        }

        return persistedState
      },
    },
  ),
)

export function useAIProvider(type: AIConfigType) {
  const store = useAIProviderStore()
  const props = store[type]
  const actions = {
    setConfig: (config: Partial<ProviderConfig>) => {
      store.setConfig(type, config)
    },
    setApiKey: (provider: AIProvider, key: string) => {
      store.setApiKey(type, provider, key)
    },
    setCustomBaseURL: (url: string) => {
      store.setCustomBaseURL(type, url)
    },
  }

  // 从 DB 加载配置，使 AI 助手/自动回复的配置与模型配置页面统一
  useEffect(() => {
    window.ipcRenderer.invoke(IPC_CHANNELS.aiProvider.getConfigByType, type).then((dbConfig: any) => {
      if (dbConfig?.provider) {
        store.syncFromDB(type, dbConfig)
      }
    })
  }, [type])

  return {
    ...props,
    ...actions,
  }
}
