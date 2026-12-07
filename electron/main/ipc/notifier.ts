import { IPC_CHANNELS } from 'shared/ipcChannels'
import { typedIpcMainHandle } from '#/utils'
import { notifyAll, testChannel, testAllChannels, getChannelTypes } from '#/notifier/NotifierManager'
import { notifyChannelDao } from '#/database'

export function registerNotifierIPC() {
  typedIpcMainHandle(
    IPC_CHANNELS.tasks.notifier.send,
    async (_, { payload }: { payload: any }) => {
      return notifyAll(payload)
    },
  )

  typedIpcMainHandle(
    IPC_CHANNELS.tasks.notifier.test,
    async (_, { channelId }: { channelId: string }) => {
      return testChannel(channelId)
    },
  )

  typedIpcMainHandle(
    IPC_CHANNELS.tasks.notifier.testAll,
    async () => {
      return testAllChannels()
    },
  )

  typedIpcMainHandle(
    IPC_CHANNELS.tasks.notifier.getChannels,
    async () => {
      return notifyChannelDao.getAllChannels()
    },
  )

  typedIpcMainHandle(
    IPC_CHANNELS.tasks.notifier.addChannel,
    async (_, { name, channelType, config }: { name: string; channelType: string; config: Record<string, string> }) => {
      return notifyChannelDao.insertChannel({ name, channelType, config, isEnabled: true, notifyOn: 'live_end' })
    },
  )

  typedIpcMainHandle(
    IPC_CHANNELS.tasks.notifier.updateChannel,
    async (_, { id, updates }: { id: string; updates: Record<string, unknown> }) => {
      return notifyChannelDao.updateChannel(id, updates as any)
    },
  )

  typedIpcMainHandle(
    IPC_CHANNELS.tasks.notifier.deleteChannel,
    async (_, { id }: { id: string }) => {
      return notifyChannelDao.deleteChannel(id)
    },
  )

  typedIpcMainHandle(
    IPC_CHANNELS.tasks.notifier.getChannelTypes,
    async () => {
      return getChannelTypes()
    },
  )
}
