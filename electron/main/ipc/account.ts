import { IPC_CHANNELS } from 'shared/ipcChannels'
import { accountDao } from '#/database'
import { typedIpcMainHandle } from '#/utils'

export function registerAccountIPC(): void {
  typedIpcMainHandle(IPC_CHANNELS.account.getAllAccounts, () => {
    return accountDao.getAllAccounts()
  })

  typedIpcMainHandle(IPC_CHANNELS.account.getAccountById, (_event, id: string) => {
    return accountDao.getAccountById(id)
  })

  typedIpcMainHandle(IPC_CHANNELS.account.createAccount, (_event, data: Record<string, unknown>) => {
    return accountDao.insertAccount(data as any)
  })

  typedIpcMainHandle(IPC_CHANNELS.account.updateAccount, (_event, id: string, updates: Record<string, unknown>) => {
    return accountDao.updateAccount(id, updates as any)
  })

  typedIpcMainHandle(IPC_CHANNELS.account.deleteAccount, (_event, id: string) => {
    return accountDao.deleteAccount(id)
  })
}
