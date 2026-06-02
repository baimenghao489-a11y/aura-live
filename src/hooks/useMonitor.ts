import { useEffect } from 'react'
import { create } from 'zustand'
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
  loadFromDatabase: () => Promise<void>
}

export const useMonitorStore = create<MonitorStore>()(
  immer((set, get) => ({
    targets: [],
    monitoringIds: [],
    statuses: {},
    history: [],
    synced: false,

    loadFromDatabase: async () => {
      try {
        const targets = await window.ipcRenderer.invoke(IPC_CHANNELS.tasks.monitor.getTargets)
        const history = await window.ipcRenderer.invoke(IPC_CHANNELS.tasks.monitor.getHistory)
        set(state => {
          state.targets = targets?.targets || []
          state.monitoringIds = targets?.monitoringIds || []
          state.history = history || []
          state.synced = true
        })
        // 对正在监控的目标，异步拉取当前直播状态
        const ids = targets?.monitoringIds || []
        if (ids.length > 0) {
          for (const targetId of ids) {
            setTimeout(async () => {
              try {
                const status = await window.ipcRenderer.invoke(IPC_CHANNELS.tasks.monitor.getStatus, targetId)
                if (status && status.data?.isLiving) {
                  useMonitorStore.getState().setStatus(targetId, status)
                }
              } catch (err) {
                console.error('拉取初始监控状态失败:', err)
              }
            }, 2000)
          }
        }
      } catch (err) {
        console.error('Failed to load monitor data from database:', err)
        set({ synced: true })
      }
    },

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
)

export function useMonitorSync() {
  const synced = useMonitorStore(s => s.synced)
  const loadFromDatabase = useMonitorStore(s => s.loadFromDatabase)

  useEffect(() => {
    if (!synced) {
      loadFromDatabase()
    }
  }, [synced, loadFromDatabase])
}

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
      setTimeout(async () => {
        try {
          const status = await window.ipcRenderer.invoke(IPC_CHANNELS.tasks.monitor.getStatus, targetId)
          if (status && status.data?.isLiving) {
            useMonitorStore.getState().setStatus(targetId, status)
          }
        } catch (err) {
          console.error('拉取监控状态失败:', err)
        }
      }, 3000)
    }
    return result
  }

  const handleStopMonitor = async (targetId: string) => {
    await window.ipcRenderer.invoke(IPC_CHANNELS.tasks.monitor.stopMonitor, targetId)
    setMonitoring(targetId, false)
    useMonitorStore.getState().setStatus(targetId, null)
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

  useIpcListener(IPC_CHANNELS.tasks.monitor.monitorEvent, (event) => {
    if (event.type === 'monitor_started') {
      setMonitoring(event.targetId, true)
      setTimeout(async () => {
        try {
          const status = await window.ipcRenderer.invoke(IPC_CHANNELS.tasks.monitor.getStatus, event.targetId)
          if (status && status.data?.isLiving) {
            useMonitorStore.getState().setStatus(event.targetId, status)
          }
        } catch (err) {
          console.error('拉取监控状态失败:', err)
        }
      }, 3000)
      return
    }
    if (event.type === 'monitor_stopped') {
      setMonitoring(event.targetId, false)
      useMonitorStore.getState().setStatus(event.targetId, null)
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
      setTimeout(async () => {
        try {
          const backendHistory = await window.ipcRenderer.invoke(IPC_CHANNELS.tasks.monitor.getHistory)
          if (backendHistory?.length > 0) {
            setHistory(backendHistory)
          }
        } catch (err) {
          console.error('刷新历史记录失败:', err)
        }
      }, 1000)
    }
  })

  const loadHistory = async (targetId?: string) => {
    const backendHistory = await window.ipcRenderer.invoke(IPC_CHANNELS.tasks.monitor.getHistory, targetId)
    if (backendHistory?.length > 0) {
      setHistory(backendHistory)
    }
  }

  return { loadHistory }
}
