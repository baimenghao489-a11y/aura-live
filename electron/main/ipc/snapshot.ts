import { IPC_CHANNELS } from 'shared/ipcChannels'
import { snapshotDao } from '#/database'
import { typedIpcMainHandle } from '#/utils'

export function registerSnapshotIPC(): void {
  typedIpcMainHandle(IPC_CHANNELS.snapshot.getSnapshotsByTarget, (_event, targetId: string, limit?: number) => {
    return snapshotDao.getSnapshotsByTarget(targetId, limit || 100)
  })

  typedIpcMainHandle(IPC_CHANNELS.snapshot.getSnapshotsByTimeRange, (_event, targetId: string, startTime: number, endTime: number) => {
    return snapshotDao.getSnapshotsByTimeRange(targetId, startTime, endTime)
  })

  typedIpcMainHandle(IPC_CHANNELS.snapshot.insertSnapshot, (_event, data: Record<string, unknown>) => {
    return snapshotDao.insertSnapshot(data as any)
  })
}
