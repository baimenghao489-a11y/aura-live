import { IPC_CHANNELS } from 'shared/ipcChannels'
import { aiProviderConfigDao } from '#/database'
import { encrypt, decrypt } from '#/utils'
import { typedIpcMainHandle } from '#/utils'

export function registerAIProviderIPC(): void {
  typedIpcMainHandle(IPC_CHANNELS.aiProvider.getAllConfigs, () => {
    return aiProviderConfigDao.getAllConfigs()
  })

  typedIpcMainHandle(IPC_CHANNELS.aiProvider.getConfigByType, (_event, type: string) => {
    return aiProviderConfigDao.getConfigByType(type)
  })

  typedIpcMainHandle(IPC_CHANNELS.aiProvider.upsertConfig, (_event, data: Record<string, unknown>) => {
    const input = data as { type: 'chat' | 'autoReply'; provider: string; model: string; apiKey: string; baseUrl: string | null; systemPrompt: string | null; isDefault: boolean }
    const apiKeyEncrypted = encrypt(input.apiKey)
    return aiProviderConfigDao.upsertConfig({
      type: input.type,
      provider: input.provider,
      model: input.model,
      apiKeyEncrypted,
      baseUrl: input.baseUrl,
      systemPrompt: input.systemPrompt,
      isDefault: input.isDefault,
    })
  })

  typedIpcMainHandle(IPC_CHANNELS.aiProvider.getDecryptedApiKey, (_event, encryptedKey: string) => {
    return decrypt(encryptedKey)
  })

  typedIpcMainHandle(IPC_CHANNELS.aiProvider.deleteConfig, (_event, id: string) => {
    return aiProviderConfigDao.deleteConfig(id)
  })
}
