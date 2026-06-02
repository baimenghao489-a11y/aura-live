import { create } from 'zustand'
import { devtools } from 'zustand/middleware'
import { IPC_CHANNELS } from 'shared/ipcChannels'

export interface ContentMonitorTarget {
  id: string
  platform: string
  authorId: string
  authorName: string
  avatarUrl?: string
  homeUrl?: string
  checkIntervalSeconds: number
  isEnabled: boolean
  lastCheckAt?: number
  isNotify: boolean
  notifyScheduleTime?: string
  createdAt: number
  updatedAt: number
}

export interface ContentMonitorRecord {
  id: string
  targetId: string
  platform: string
  authorId: string
  authorName: string
  contentId: string
  contentType?: string
  title?: string
  description?: string
  contentUrl?: string
  picUrl?: string
  downloadUrl?: string
  isDownloaded: boolean
  publishedAt?: number
  isNotified: boolean
  createdAt: number
}

export const platformLabels: Record<string, string> = {
  bilibili: 'B站',
  weibo: '微博',
  xiaohongshu: '小红书',
  douyin: '抖音',
  douyu: '斗鱼',
  huya: '虎牙',
}

export const platformIcons: Record<string, string> = {
  bilibili: '📺',
  weibo: '📱',
  xiaohongshu: '📕',
  douyin: '🎵',
  douyu: '🐟',
  huya: '🐯',
}

interface ContentMonitorState {
  targets: ContentMonitorTarget[]
  loaded: boolean

  loadTargets: () => Promise<void>
  addTarget: (data: { platform: string; authorId: string; authorName: string; avatarUrl?: string; homeUrl?: string; checkIntervalSeconds?: number; isNotify?: boolean; notifyScheduleTime?: string }) => Promise<ContentMonitorTarget>
  updateTarget: (id: string, updates: Partial<ContentMonitorTarget>) => Promise<boolean>
  deleteTarget: (id: string) => Promise<boolean>
}

export const useContentMonitor = create<ContentMonitorState>()(
  devtools(
    (set, get) => ({
      targets: [],
      loaded: false,

      loadTargets: async () => {
        try {
          const targets: any = await window.ipcRenderer.invoke(IPC_CHANNELS.tasks.contentMonitor.getTargets)
          if (Array.isArray(targets)) {
            set({ targets, loaded: true })
          }
        } catch (err) {
          console.error('Failed to load content monitor targets:', err)
        }
      },

      addTarget: async (data) => {
        const target: any = await window.ipcRenderer.invoke(IPC_CHANNELS.tasks.contentMonitor.addTarget, data)
        const targets = get().targets
        set({ targets: [target, ...targets] })
        return target
      },

      updateTarget: async (id, updates) => {
        const result: boolean = await window.ipcRenderer.invoke(IPC_CHANNELS.tasks.contentMonitor.updateTarget, { id, updates })
        if (result) {
          const targets = get().targets.map(t => t.id === id ? { ...t, ...updates } : t)
          set({ targets })
        }
        return result
      },

      deleteTarget: async (id) => {
        const result: boolean = await window.ipcRenderer.invoke(IPC_CHANNELS.tasks.contentMonitor.deleteTarget, { id })
        if (result) {
          const targets = get().targets.filter(t => t.id !== id)
          set({ targets })
        }
        return result
      },
    }),
    { name: 'content-monitor' },
  ),
)
