import { create } from 'zustand'
import { persist } from 'zustand/middleware'
import { immer } from 'zustand/middleware/immer'
import { IPC_CHANNELS } from 'shared/ipcChannels'
import { useIpcListener } from './useIpc'

interface MonitorStore {
  targets: LiveMonitorTarget[]
  monitoringIds: string[]
  statuses: Record<string, LiveMonitorEvent | null>
  history: MonitorHistoryRecord[]
  synced: boolean
  addTarget: (target: LiveMonitorTarget) => void
  removeTarget: (targetId: string) => void
  updateTarget: (targetId: string, updates: Partial<LiveMonitorTarget>) => void
  setStatus: (targetId: string, event: LiveMonitorEvent | null) => void
  setHistory: (history: MonitorHistoryRecord[]) => void
  addHistoryRecord: (record: MonitorHistoryRecord) => void
  setMonitoring: (targetId: string, active: boolean) => void
  setSynced: (synced: boolean) => void
}

export const useMonitorStore = create<MonitorStore>()(
  persist(
    immer((set, get) => ({
      targets: [],
      monitoringIds: [],
      statuses: {},
      history: [],
      synced: false,

      addTarget: (target) =>
        set(state => {
          state.targets.push(target)
        }),

      removeTarget: (targetId) =>
        set(state => {
          state.targets = state.targets.filter(t => t.id !== targetId)
          state.monitoringIds = state.monitoringIds.filter(id => id !== targetId)
          delete state.statuses[targetId]
        }),

      updateTarget: (targetId, updates) =>
        set(state => {
          const idx = state.targets.findIndex(t => t.id === targetId)
          if (idx !== -1) {
            Object.assign(state.targets[idx], updates)
          }
        }),

      setStatus: (targetId, event) =>
        set(state => {
          state.statuses[targetId] = event
        }),

      setHistory: (history) =>
        set(state => {
          state.history = history
        }),

      addHistoryRecord: (record) =>
        set(state => {
          state.history.unshift(record)
        }),

      setMonitoring: (targetId, active) =>
        set(state => {
          if (active) {
            if (!state.monitoringIds.includes(targetId)) {
              state.monitoringIds.push(targetId)
            }
          } else {
            state.monitoringIds = state.monitoringIds.filter(id => id !== targetId)
          }
        }),

      setSynced: (synced) =>
        set(state => {
          state.synced = synced
        }),
    })),
    {
      name: 'monitor-storage',
      partialize: state => ({
        targets: state.targets,
        history: state.history,
      }),
    },
  ),
)

export function useMonitorActions() {
  const addTarget = useMonitorStore(s => s.addTarget)
  const removeTarget = useMonitorStore(s => s.removeTarget)
  const updateTarget = useMonitorStore(s => s.updateTarget)
  const setMonitoring = useMonitorStore(s => s.setMonitoring)

  const handleAddTarget = async (target: LiveMonitorTarget) => {
    addTarget(target)
    const result = await window.ipcRenderer.invoke(IPC_CHANNELS.tasks.monitor.addTarget, target)
    if (result?.ok) {
      setMonitoring(target.id, true)
      setTimeout(async () => {
        const status = await window.ipcRenderer.invoke(IPC_CHANNELS.tasks.monitor.getStatus, target.id)
        if (status && status.data?.isLiving) {
          useMonitorStore.getState().setStatus(target.id, status)
        }
      }, 5000)
    }
    return result
  }

  const handleRemoveTarget = async (targetId: string) => {
    removeTarget(targetId)
    await window.ipcRenderer.invoke(IPC_CHANNELS.tasks.monitor.removeTarget, targetId)
  }

  const handleStartMonitor = async (targetId: string) => {
    const result = await window.ipcRenderer.invoke(IPC_CHANNELS.tasks.monitor.startMonitor, targetId)
    if (result?.ok) {
      setMonitoring(targetId, true)
    }
    return result
  }

  const handleStopMonitor = async (targetId: string) => {
    await window.ipcRenderer.invoke(IPC_CHANNELS.tasks.monitor.stopMonitor, targetId)
    setMonitoring(targetId, false)
  }

  const handleUpdateTarget = async (targetId: string, updates: Partial<LiveMonitorTarget>) => {
    const result = await window.ipcRenderer.invoke(IPC_CHANNELS.tasks.monitor.updateTarget, targetId, updates)
    if (result && 'ok' in result && (result as any).ok) {
      updateTarget(targetId, updates)
    }
    return result as any as { ok: boolean; error?: string }
  }

  return {
    handleAddTarget,
    handleRemoveTarget,
    handleStartMonitor,
    handleStopMonitor,
    handleUpdateTarget,
    updateTarget,
  }
}

export function useMonitorEvents() {
  const setStatus = useMonitorStore(s => s.setStatus)
  const addHistoryRecord = useMonitorStore(s => s.addHistoryRecord)
  const setHistory = useMonitorStore(s => s.setHistory)
  const setMonitoring = useMonitorStore(s => s.setMonitoring)
  const history = useMonitorStore(s => s.history)

  useIpcListener(IPC_CHANNELS.tasks.monitor.monitorEvent, (event) => {
    if (event.type === 'monitor_started') {
      setMonitoring(event.targetId, true)
      return
    }
    if (event.type === 'monitor_stopped') {
      setMonitoring(event.targetId, false)
      return
    }

    setStatus(event.targetId, event)

    if (event.type === 'live_end' && event.data) {
      const record: MonitorHistoryRecord = {
        id: `${event.targetId}_${event.timestamp}`,
        targetId: event.targetId,
        platform: event.data.platform,
        hostName: event.data.hostName,
        startTime: event.data.startTime ?? event.timestamp,
        endTime: event.timestamp,
        duration: event.data.startTime ? event.timestamp - event.data.startTime : undefined,
      }
      addHistoryRecord(record)
    }
  })

  const loadHistory = async (targetId?: string) => {
    const backendHistory = await window.ipcRenderer.invoke(IPC_CHANNELS.tasks.monitor.getHistory, targetId)
    if (backendHistory?.length > 0) {
      const existingIds = new Set(history.map(r => r.id))
      const merged = [...history]
      for (const record of backendHistory) {
        if (!existingIds.has(record.id)) {
          merged.push(record)
        }
      }
      merged.sort((a, b) => b.startTime - a.startTime)
      setHistory(merged)
    }
  }

  return { loadHistory }
}

export function useSyncTargets() {
  const synced = useMonitorStore(s => s.synced)
  const setSynced = useMonitorStore(s => s.setSynced)
  const targets = useMonitorStore(s => s.targets)
  const setMonitoring = useMonitorStore(s => s.setMonitoring)
  const setStatus = useMonitorStore(s => s.setStatus)

  const pollStatus = async (targetId: string, maxAttempts = 8) => {
    for (let i = 0; i < maxAttempts; i++) {
      await new Promise(r => setTimeout(r, 1500))
      try {
        const status = await window.ipcRenderer.invoke(IPC_CHANNELS.tasks.monitor.getStatus, targetId)
        if (status?.data?.isLiving) {
          setStatus(targetId, status)
          return
        }
      } catch {}
    }
  }

  const doSync = async () => {
    if (synced) return

    try {
      const result = await window.ipcRenderer.invoke(IPC_CHANNELS.tasks.monitor.getTargets)
      for (const target of targets) {
        const exists = result?.targets?.some((t: LiveMonitorTarget) => t.id === target.id)

        if (!exists) {
          const addResult = await window.ipcRenderer.invoke(IPC_CHANNELS.tasks.monitor.addTarget, target)
          if (addResult?.ok) {
            setMonitoring(target.id, true)
          }
        } else {
          if (!result.monitoringIds?.includes(target.id)) {
            await window.ipcRenderer.invoke(IPC_CHANNELS.tasks.monitor.startMonitor, target.id)
          }
          setMonitoring(target.id, true)
          const status = await window.ipcRenderer.invoke(IPC_CHANNELS.tasks.monitor.getStatus, target.id)
          if (status?.data?.isLiving) {
            setStatus(target.id, status)
          }
        }

        pollStatus(target.id)
      }
    } catch (err) {
      console.warn('同步监控目标失败:', err)
    }
    setSynced(true)
  }

  return { doSync, synced }
}
