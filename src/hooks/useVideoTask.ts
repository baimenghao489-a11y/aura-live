import { create } from 'zustand'
import { immer } from 'zustand/middleware/immer'
import { IPC_CHANNELS } from 'shared/ipcChannels'
import { useIpcListener } from './useIpc'

interface VideoTaskStore {
  tasks: VideoTaskData[]
  loading: boolean
  setTasks: (tasks: VideoTaskData[]) => void
  updateTask: (taskId: string, updates: Partial<VideoTaskData>) => void
  removeTask: (taskId: string) => void
}

export const useVideoTaskStore = create<VideoTaskStore>()(
  immer((set) => ({
    tasks: [],
    loading: false,

    setTasks: (tasks) =>
      set(state => {
        state.tasks = tasks
      }),

    updateTask: (taskId, updates) =>
      set(state => {
        const idx = state.tasks.findIndex(t => t.id === taskId)
        if (idx !== -1) {
          Object.assign(state.tasks[idx], updates)
        }
      }),

    removeTask: (taskId) =>
      set(state => {
        state.tasks = state.tasks.filter(t => t.id !== taskId)
      }),
  })),
)

export function useVideoTaskActions() {
  const setTasks = useVideoTaskStore(s => s.setTasks)
  const updateTask = useVideoTaskStore(s => s.updateTask)
  const removeTask = useVideoTaskStore(s => s.removeTask)

  useIpcListener(IPC_CHANNELS.tasks.videoTask.taskStatus, (task: VideoTaskData) => {
    updateTask(task.id, task)
  })

  const loadTasks = async () => {
    const tasks = await window.ipcRenderer.invoke(IPC_CHANNELS.tasks.videoTask.getAll)
    setTasks(tasks)
  }

  const getTasksByFileId = async (fileId: string): Promise<VideoTaskData[]> => {
    return window.ipcRenderer.invoke(IPC_CHANNELS.tasks.videoTask.getByFileId, fileId)
  }

  const createTask = async (params: {
    recordingId: string
    fileId?: string
    historyId?: string
    targetId?: string
    mode: 'data_only' | 'video_full'
  }) => {
    const task = await window.ipcRenderer.invoke(IPC_CHANNELS.tasks.videoTask.create, params)
    setTasks([task, ...useVideoTaskStore.getState().tasks])
    return task
  }

  const deleteTask = async (taskId: string) => {
    const result = await window.ipcRenderer.invoke(IPC_CHANNELS.tasks.videoTask.delete, taskId)
    if (result) {
      removeTask(taskId)
    }
    return result
  }

  return { loadTasks, createTask, deleteTask, getTasksByFileId }
}
