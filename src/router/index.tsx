import { createHashRouter, Navigate } from 'react-router'
import AIChat from '@/pages/AIChat'
import AutoMessage from '@/pages/AutoMessage'
import AutoPopUp from '@/pages/AutoPopUp'
import AutoReply from '@/pages/AutoReply'
import AutoReplySettings from '@/pages/AutoReply/AutoReplySettings'
import LiveControl from '@/pages/LiveControl'
import MonitorPage from '@/pages/Monitor'
import AddMonitorPage from '@/pages/Monitor/AddMonitor'
import EditMonitorPage from '@/pages/Monitor/EditMonitor'
import MonitorHistoryPage from '@/pages/Monitor/MonitorHistory'
import MonitorHistoryDetailPage from '@/pages/Monitor/MonitorHistoryDetail'
import LiveReviewPage from '@/pages/LiveReview'
import NotifySettingsPage from '@/pages/NotifySettings'
import MonitorDataPage from '@/pages/Monitor/MonitorData'
import MonitorRoomDetailPage from '@/pages/Monitor/MonitorRoomDetail'
import MonitorDashboardPage from '@/pages/Monitor/MonitorDashboard'
import BigScreenPage from '@/pages/Monitor/BigScreen'
import ContentMonitorPage from '@/pages/Monitor/ContentMonitor'
import AnchorDetail from '@/pages/Monitor/ContentMonitor/AnchorDetail'
import ContentVideoDetail from '@/pages/Monitor/ContentMonitor/ContentVideoDetail'
import ContentAnalysisPage from '@/pages/Monitor/ContentMonitor/ContentAnalysis'
import RecordingTasksPage from '@/pages/Record'
import RecordingFilesPage from '@/pages/Record/RecordingFiles'
import RecordingSettingsPage from '@/pages/Record/RecordingSettings'
import ClipLibrary from '@/pages/Clips'
import RedPacket from '@/pages/RedPacket'
import Settings from '@/pages/SettingsPage'
import ModelSettingsPage from '@/pages/ModelSettings'
import App from '../App'

export const router = createHashRouter([
  {
    path: '/',
    element: <App />,
    children: [
      // 直播控制台
      { path: '/', element: <LiveControl /> },
      { path: '/auto-message', element: <AutoMessage /> },
      { path: '/auto-popup', element: <AutoPopUp /> },
      { path: '/auto-reply', element: <AutoReply /> },
      { path: '/auto-reply/settings', element: <AutoReplySettings /> },
      { path: '/red-packet', element: <RedPacket /> },
      { path: '/ai-chat', element: <AIChat /> },
      { path: '/business-data', element: <Navigate to="/" replace /> },

      // 直播监控
      { path: '/monitor', element: <MonitorPage /> },
      { path: '/monitor/add', element: <AddMonitorPage /> },
      { path: '/monitor/edit/:targetId', element: <EditMonitorPage /> },
      { path: '/monitor/history', element: <MonitorHistoryPage /> },
      { path: '/monitor/history/:historyId', element: <MonitorHistoryDetailPage /> },
      { path: '/monitor/history/:historyId/review', element: <LiveReviewPage /> },
      { path: '/monitor/data', element: <MonitorDataPage /> },
      { path: '/monitor/data/:targetId', element: <MonitorRoomDetailPage /> },
      { path: '/monitor/dashboard', element: <MonitorDashboardPage /> },
      { path: '/monitor/big-screen/:targetId', element: <BigScreenPage /> },
      { path: '/monitor/content', element: <ContentMonitorPage /> },
      { path: '/monitor/content/:id', element: <AnchorDetail /> },
      { path: '/monitor/content/:id/detail/:recordId', element: <ContentVideoDetail /> },
      { path: '/monitor/content/analysis/:fileId', element: <ContentAnalysisPage /> },

      // 录制管理
      { path: '/record', element: <RecordingTasksPage /> },
      { path: '/record/files', element: <RecordingFilesPage /> },
      { path: '/record/settings', element: <RecordingSettingsPage /> },

      // 切片库
      { path: '/clips', element: <ClipLibrary /> },

      // 系统设置
      { path: '/settings', element: <Settings /> },
      { path: '/settings/models', element: <ModelSettingsPage /> },
      { path: '/settings/notify', element: <NotifySettingsPage /> },
    ],
  },
])
