import { create } from 'zustand'
import { persist } from 'zustand/middleware'
import { immer } from 'zustand/middleware/immer'
import { useEffect } from 'react'
import { IPC_CHANNELS } from 'shared/ipcChannels'
import { EVENTS, eventEmitter } from '@/utils/events'
import { clearAccountStorage } from '@/utils/storage'

export interface Account {
  id: string
  name: string
  platform?: string
  avatarUrl?: string | null
  tags?: string[] | null
  contentStyle?: string | null
}

interface AccountsStore {
  accounts: Account[]
  currentAccountId: string
  loaded: boolean
  setLoaded: (loaded: boolean) => void
  addAccount: (name: string, platform?: string) => Promise<string>
  removeAccount: (id: string) => Promise<void>
  switchAccount: (id: string) => void
  getCurrentAccount: () => Account | undefined
  updateAccountName: (id: string, name: string) => Promise<void>
  loadFromDatabase: () => Promise<void>
}

export const useAccounts = create<AccountsStore>()(
  persist(
    immer((set, get) => ({
      accounts: [{ id: 'default', name: '默认账号' }],
      currentAccountId: 'default',
      loaded: false,
      setLoaded: (loaded: boolean) => set({ loaded }),

      loadFromDatabase: async () => {
        try {
          const accounts: { id: string; accountName: string; platform: string; avatarUrl: string | null; tags: string[] | null; contentStyle: string | null }[] = await window.ipcRenderer.invoke(
            IPC_CHANNELS.account.getAllAccounts,
          )
          if (accounts.length > 0) {
            set(state => {
              state.accounts = accounts.map((acc: { id: string; accountName: string; platform: string; avatarUrl: string | null; tags: string[] | null; contentStyle: string | null }) => ({
                id: acc.id,
                name: acc.accountName,
                platform: acc.platform,
                avatarUrl: acc.avatarUrl,
                tags: acc.tags,
                contentStyle: acc.contentStyle,
              }))
              if (!state.accounts.find(a => a.id === state.currentAccountId)) {
                state.currentAccountId = state.accounts[0]?.id || 'default'
              }
              state.loaded = true
            })
          } else {
            set({ loaded: true })
          }
        } catch (err) {
          console.error('Failed to load accounts from database:', err)
          set({ loaded: true })
        }
      },

      addAccount: async (name: string, platform?: string) => {
        const newId = crypto.randomUUID()
        try {
          await window.ipcRenderer.invoke(IPC_CHANNELS.account.createAccount, {
            id: newId,
            platform: platform || 'unknown',
            accountName: name,
            avatarUrl: null,
            cookie: null,
            status: 'active',
          })
        } catch (err) {
          console.error('Failed to create account in database:', err)
        }
        set(state => {
          state.accounts.push({
            id: newId,
            name,
            platform,
          })
          eventEmitter.emit(EVENTS.ACCOUNT_ADDED, newId, name)
        })
        return newId
      },

      removeAccount: async (id: string) => {
        if (id === 'default') {
          return
        }
        try {
          await window.ipcRenderer.invoke(IPC_CHANNELS.account.deleteAccount, id)
        } catch (err) {
          console.error('Failed to delete account from database:', err)
        }
        clearAccountStorage(id)
        set(state => {
          state.accounts = state.accounts.filter(acc => acc.id !== id)
          if (state.currentAccountId === id) {
            state.currentAccountId = 'default'
          }
          eventEmitter.emit(EVENTS.ACCOUNT_REMOVED, id)
        })
      },

      switchAccount: (id: string) => {
        set(state => {
          state.currentAccountId = id
          eventEmitter.emit(EVENTS.ACCOUNT_SWITCHED, id)
        })
      },

      getCurrentAccount: () => {
        return get().accounts.find(acc => acc.id === get().currentAccountId)
      },

      updateAccountName: async (id: string, name: string) => {
        set(state => {
          const account = state.accounts.find(acc => acc.id === id)
          if (account) {
            account.name = name
          }
        })
        try {
          await window.ipcRenderer.invoke(IPC_CHANNELS.account.updateAccount, id, {
            accountName: name,
          })
        } catch (err) {
          console.error('Failed to update account name in database:', err)
        }
      },
    })),
    {
      name: 'accounts-storage',
      partialize: state => ({
        accounts: state.accounts,
        currentAccountId: state.currentAccountId,
      }),
      version: 2,
      migrate: (persistedState: unknown, version: number) => {
        if (version < 2) {
          const oldState = persistedState as {
            accounts: Account[]
            currentAccountId: string
          }
          return {
            ...oldState,
            loaded: false,
          }
        }
        return persistedState as AccountsStore
      },
    },
  ),
)

export function useAccountsWithSync() {
  const store = useAccounts()
  const loaded = useAccounts(s => s.loaded)
  const loadFromDatabase = useAccounts(s => s.loadFromDatabase)

  useEffect(() => {
    if (!loaded) {
      loadFromDatabase()
    }
  }, [loaded, loadFromDatabase])

  return store
}
