import { IPC_CHANNELS } from 'shared/ipcChannels'
import { autoReplyRuleDao } from '#/database'
import { typedIpcMainHandle } from '#/utils'

export function registerAutoReplyRuleIPC(): void {
  typedIpcMainHandle(IPC_CHANNELS.autoReplyRule.getRulesByAccount, (_event, accountId: string) => {
    return autoReplyRuleDao.getRulesByAccount(accountId)
  })

  typedIpcMainHandle(IPC_CHANNELS.autoReplyRule.createRule, (_event, data: Record<string, unknown>) => {
    return autoReplyRuleDao.insertRule(data as any)
  })

  typedIpcMainHandle(IPC_CHANNELS.autoReplyRule.updateRule, (_event, id: string, updates: Record<string, unknown>) => {
    return autoReplyRuleDao.updateRule(id, updates as any)
  })

  typedIpcMainHandle(IPC_CHANNELS.autoReplyRule.deleteRule, (_event, id: string) => {
    return autoReplyRuleDao.deleteRule(id)
  })
}
