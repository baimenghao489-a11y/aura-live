import { create } from 'zustand'
import { persist } from 'zustand/middleware'
import { immer } from 'zustand/middleware/immer'
import { IPC_CHANNELS } from 'shared/ipcChannels'
import { useIpcListener } from './useIpc'

interface RecordingStore {
  tasks: RecordingTask[]
  files: RecordingFile[]
  config: RecordingConfig
  setTasks: (tasks: RecordingTask[]) => void
  setFiles: (files: RecordingFile[]) => void
  updateTask: (taskId: string, updates: Partial<RecordingTask>) => void
  setConfig: (config: RecordingConfig) => void
  removeFile: (fileId: string) => void
}

const defaultConfig: RecordingConfig = {
  outputDir: '',
  autoRecord: false,
  segmentDuration: 3600,
  maxRetentionDays: 30,
  format: 'flv',
  quality: 'best',
}

export const useRecordingStore = create<RecordingStore>()(
  persist(
    immer((set) => ({
      tasks: [],
      files: [],
      config: defaultConfig,

      setTasks: (tasks) =>
        set(state => {
          state.tasks = tasks
        }),

      setFiles: (files) =>
        set(state => {
          state.files = files
        }),

      updateTask: (taskId, updates) =>
        set(state => {
          const idx = state.tasks.findIndex(t => t.id === taskId)
          if (idx !== -1) {
            Object.assign(state.tasks[idx], updates)
          } else {
            state.tasks.push(updates as RecordingTask)
          }
        }),

      setConfig: (config) =>
        set(state => {
          state.config = config
        }),

      removeFile: (fileId) =>
        set(state => {
          state.files = state.files.filter(f => f.id !== fileId)
        }),
    })),
    {
      name: 'recording-storage',
      partialize: state => ({
        config: state.config,
      }),
    },
  ),
)

export function useRecordingActions() {
  const setTasks = useRecordingStore(s => s.setTasks)
  const setFiles = useRecordingStore(s => s.setFiles)
  const setConfig = useRecordingStore(s => s.setConfig)
  const updateTask = useRecordingStore(s => s.updateTask)
  const removeFile = useRecordingStore(s => s.removeFile)

  useIpcListener(IPC_CHANNELS.tasks.recording.taskStatus, (task) => {
    updateTask(task.id, task)
  })

  const startRecording = async (targetId: string, streamUrl: string) => {
    return window.ipcRenderer.invoke(IPC_CHANNELS.tasks.recording.start, targetId, streamUrl)
  }

  const stopRecording = async (targetId: string) => {
    await window.ipcRenderer.invoke(IPC_CHANNELS.tasks.recording.stop, targetId)
  }

  const loadTasks = async () => {
    const tasks = await window.ipcRenderer.invoke(IPC_CHANNELS.tasks.recording.getTasks)
    setTasks(tasks)
  }

  const loadFiles = async () => {
    const files = await window.ipcRenderer.invoke(IPC_CHANNELS.tasks.recording.getFiles)
    setFiles(files)
  }

  const loadConfig = async () => {
    const config = await window.ipcRenderer.invoke(IPC_CHANNELS.tasks.recording.getConfig)
    setConfig(config)
  }

  const updateConfig = async (config: Partial<RecordingConfig>) => {
    await window.ipcRenderer.invoke(IPC_CHANNELS.tasks.recording.updateConfig, config)
    await loadConfig()
  }

  const openFolder = async () => {
    await window.ipcRenderer.invoke(IPC_CHANNELS.tasks.recording.openFolder)
  }

  const deleteFile = async (fileId: string) => {
    await window.ipcRenderer.invoke(IPC_CHANNELS.tasks.recording.deleteFile, fileId)
    removeFile(fileId)
  }

  const syncFiles = async () => {
    const result = await window.ipcRenderer.invoke(IPC_CHANNELS.tasks.recording.syncFiles)
    // After syncing, reload to pick up new files
    const files = await window.ipcRenderer.invoke(IPC_CHANNELS.tasks.recording.getFiles)
    setFiles(files)
    return result as { synced: boolean; imported: number }
  }

  return {
    startRecording,
    stopRecording,
    loadTasks,
    loadFiles,
    loadConfig,
    updateConfig,
    openFolder,
    deleteFile,
    syncFiles,
  }
}
