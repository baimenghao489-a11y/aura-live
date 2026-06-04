import { NavLink } from 'react-router'
import { EyeIcon, FolderOpenIcon, HistoryIcon, VideoIcon, BarChart3Icon, BellIcon, RssIcon, TrendingUpIcon, FilmIcon } from 'lucide-react'
import { abilities, autoReplyPlatforms } from '@/abilities'
import { useCurrentAutoMessage } from '@/hooks/useAutoMessage'
import { useCurrentAutoPopUp } from '@/hooks/useAutoPopUp'
import { useAutoReply } from '@/hooks/useAutoReply'
import { useCurrentLiveControl } from '@/hooks/useLiveControl'
import { useRecordingStore } from '@/hooks/useRecording'
import { cn } from '@/lib/utils'
import {
  CarbonBlockStorage,
  CarbonChat,
  CarbonContentDeliveryNetwork,
  CarbonGift,
  CarbonIbmEventAutomation,
  CarbonIbmWatsonTextToSpeech,
  CarbonSettings,
} from '../icons/carbon'

interface SidebarTab {
  path: string
  name: string
  isRunning?: boolean
  icon: React.ReactNode
  platform?: LiveControlPlatform[]
}

interface SidebarCategory {
  name: string
  items: SidebarTab[]
}

export default function Sidebar() {
  const isAutoMessageRunning = useCurrentAutoMessage(context => context.isRunning)
  const isAutoPopupRunning = useCurrentAutoPopUp(context => context.isRunning)
  const { isRunning: isAutoReplyRunning } = useAutoReply()
  const platform = useCurrentLiveControl(context => context.platform)
  const recordingTasks = useRecordingStore(s => s.tasks)
  const isRecording = recordingTasks.some(t => t.status === 'recording')

  const categories: SidebarCategory[] = [
    {
      name: '直播控制台',
      items: [
        { path: '/', name: '打开中控台', icon: <CarbonContentDeliveryNetwork className="w-5 h-5" /> },
        { path: '/auto-message', name: '自动发言', isRunning: isAutoMessageRunning, icon: <CarbonChat className="w-5 h-5" /> },
        { path: '/auto-popup', name: '自动弹窗', isRunning: isAutoPopupRunning, icon: <CarbonBlockStorage className="w-5 h-5" /> },
        { path: '/auto-reply', name: '自动回复', isRunning: isAutoReplyRunning, icon: <CarbonIbmEventAutomation className="w-5 h-5" />, platform: autoReplyPlatforms },
        { path: '/red-packet', name: '一键发红包', icon: <CarbonGift className="w-5 h-5" />, platform: ['douyin', 'buyin'] },
        { path: '/business-data', name: '经营数据', icon: <TrendingUpIcon className="w-5 h-5" />, platform: ['douyin', 'buyin'] },
        { path: '/ai-chat', name: 'AI 助手', icon: <CarbonIbmWatsonTextToSpeech className="w-5 h-5" /> },
      ],
    },
    {
      name: '直播监控',
      items: [
        { path: '/monitor', name: '开播监控', icon: <EyeIcon className="w-5 h-5" /> },
        { path: '/monitor/data', name: '直播间数据', icon: <BarChart3Icon className="w-5 h-5" /> },
        { path: '/monitor/history', name: '监控历史', icon: <HistoryIcon className="w-5 h-5" /> },
        { path: '/monitor/content', name: '内容监测', icon: <RssIcon className="w-5 h-5" /> },
      ],
    },
    {
      name: '录制管理',
      items: [
        { path: '/record', name: '录制任务', isRunning: isRecording, icon: <VideoIcon className="w-5 h-5" /> },
        { path: '/record/files', name: '录制文件', icon: <FolderOpenIcon className="w-5 h-5" /> },
        { path: '/clips', name: '切片库', icon: <FilmIcon className="w-5 h-5" /> },
      ],
    },
    {
      name: '系统设置',
      items: [
        { path: '/settings', name: '应用设置', icon: <CarbonSettings className="w-5 h-5" /> },
        { path: '/settings#model', name: '模型配置', icon: <CarbonIbmWatsonTextToSpeech className="w-5 h-5" /> },
        { path: '/settings/notify', name: '通知渠道', icon: <BellIcon className="w-5 h-5" /> },
      ],
    },
  ]

  return (
    <aside className="w-64 min-w-[256px] bg-background border-r overflow-y-auto">
      <div className="p-6">
        <h2 className="text-lg font-semibold mb-4">功能列表</h2>
        <nav className="space-y-6">
          {categories.map(category => {
            const filteredItems = category.items.filter(tab => {
              if (tab.platform) {
                return tab.platform.includes(platform)
              }
              return true
            })
            if (filteredItems.length === 0) return null

            return (
              <div key={category.name}>
                <h3 className="text-xs font-medium text-muted-foreground uppercase tracking-wider mb-2">
                  {category.name}
                </h3>
                <div className="space-y-1">
                  {filteredItems.map(tab => (
                    <NavLink
                      key={tab.path}
                      to={tab.path}
                      className={({ isActive }) =>
                        cn(
                          'flex items-center gap-3 px-3 py-2 text-sm font-medium rounded-lg transition-all relative',
                          isActive
                            ? 'bg-primary/10 text-primary shadow-xs'
                            : 'text-muted-foreground hover:bg-muted hover:text-foreground',
                        )
                      }
                    >
                      {tab.icon}
                      <span>{tab.name}</span>
                      {tab.isRunning && (
                        <span className="absolute right-3 w-2 h-2 rounded-full bg-emerald-500 animate-pulse" />
                      )}
                    </NavLink>
                  ))}
                </div>
              </div>
            )
          })}
        </nav>
      </div>
    </aside>
  )
}
