declare type Account = {
  readonly id: string
  name: string
}

declare interface ProviderInfo {
  name: string
  baseURL: string
  apiUrl: string
  models: string[]
}

declare type LiveControlPlatform =
  | 'douyin'
  | 'buyin'
  | 'eos'
  | 'xiaohongshu'
  | 'pgy'
  | 'wxchannel'
  | 'kuaishou'
  | 'taobao'
  | 'dev'

declare type GoodsItem = {
  id: number
  /** 单品循环弹窗次数，默认 1 */
  repeatCount?: number
  /** 单品弹窗间隔 [min, max] 毫秒，不设则用全局间隔 */
  itemInterval?: [number, number]
}

declare type AutoPopupConfig = {
  scheduler: {
    interval: [number, number]
  }
  goodsIds: number[]
  goodsItems?: GoodsItem[]
  random?: boolean
}

declare type AutoPopupTask = {
  type: 'auto-popup'
  config: AutoPopupConfig
}

declare type AutoCommentConfig = {
  scheduler: {
    interval: [number, number]
  }
  messages: {
    content: string
    pinTop: boolean
  }[]
  random?: boolean
  extraSpaces?: boolean
  unlimitedLength?: boolean
}

declare type AutoCommentTask = {
  type: 'auto-comment'
  config: AutoCommentConfig
}

declare type SendBatchMessagesConfig = {
  messages: string[]
  count: number
  noSpace?: boolean
}

declare type SendBatchMessagesTask = {
  type: 'send-batch-messages'
  config: SendBatchMessagesConfig
}

declare interface CommentListenerConfig {
  source: 'compass' | 'control' | 'wechat-channel' | 'xiaohongshu' | 'taobao' | 'kuaishou'
  ws?: {
    port: number
  }
}

declare type CommentListenerTask = {
  type: 'comment-listener'
  config: CommentListenerConfig
}

declare type PinCommentTask = {
  type: 'pin-comment'
  config: {
    comment: string
  }
}

declare type LiveControlTask =
  | AutoPopupTask
  | AutoCommentTask
  | SendBatchMessagesTask
  | CommentListenerTask
  | PinCommentTask

declare type DouyinLiveMessage = {
  time: number
} & (
  | CommentMessage
  | RoomEnterMessage
  | RoomLikeMessage
  | LiveOrderMessage
  | SubscribeMerchantBrandVipMessage
  | RoomFollowMessage
  | EcomFansclubParticipateMessage
)

interface CommentMessage {
  msg_type: 'comment'
  msg_id: string
  nick_name: string
  content: string
}

interface RoomEnterMessage {
  msg_type: 'room_enter'
  msg_id: string
  nick_name: string
  user_id: string
}

interface RoomLikeMessage {
  msg_type: 'room_like'
  msg_id: string
  nick_name: string
  user_id: string
}

interface SubscribeMerchantBrandVipMessage {
  msg_type: 'subscribe_merchant_brand_vip'
  msg_id: string
  nick_name: string
  user_id: string
  content: string
}

interface RoomFollowMessage {
  msg_type: 'room_follow'
  msg_id: string
  nick_name: string
  user_id: string
}

interface EcomFansclubParticipateMessage {
  msg_type: 'ecom_fansclub_participate'
  msg_id: string
  nick_name: string
  user_id: string
  content: string
}

interface LiveOrderMessage {
  msg_type: 'live_order'
  nick_name: string
  msg_id: string
  order_status: '已下单' | '已付款' | '未知状态'
  order_ts: number
  product_id: string
  product_title: string
  price?: number
}

declare type WechatChannelLiveMessage = {
  msg_type: 'wechat_channel_live_msg'
  msg_id: string
  nick_name: string
  user_id: string
  content: string
  time: number
}

declare type XiaohongshuCommentLiveMessage = {
  msg_type: 'xiaohongshu_comment'
  msg_id: string
  nick_name: string
  user_id: string
  content: string
  time: number
}

declare type TaobaoCommentLiveMessage = {
  msg_type: 'taobao_comment'
  msg_id: string
  nick_name: string
  user_id: string
  content: string
  time: number
}

declare type LiveMessage =
  | WechatChannelLiveMessage
  | DouyinLiveMessage
  | XiaohongshuCommentLiveMessage
  | TaobaoCommentLiveMessage

// ========== 直播监控相关类型 ==========

declare type MonitorPlatform =
  | 'douyin'
  | 'buyin'
  | 'kuaishou'
  | 'wxchannel'
  | 'taobao'
  | 'bilibili'
  | 'huya'
  | 'douyu'
  | 'xiaohongshu'

declare interface LiveMonitorTarget {
  id: string
  platform: MonitorPlatform
  url: string
  hostName: string
  alias?: string
  interval?: number
  enableRecording?: boolean
  tags?: string[]
  notifyOnLiveStart?: boolean
  notifyOnLiveEnd?: boolean
  notifyOnReview?: boolean
  createdAt: number
}

declare interface LiveGiftUser {
  userId: string
  nickname: string
  avatarUrl?: string
  giftName: string
  giftCount: number
  giftAmount: number
  giftImageUrl?: string
}

declare interface LiveStatusInfo {
  isLiving: boolean
  hostName: string
  roomName: string
  title?: string
  viewerCount?: number
  likeCount?: number
  startTime?: number
  coverUrl?: string
  platform: MonitorPlatform
  streamUrls?: LiveStreamUrl[]
  followerCount?: number
  giftAmount?: number
  commentCount?: number
  orderCount?: number
  products?: LiveProductData[]
  roomId?: string
  shortId?: string
  statusCode?: number
  userAvatarUrl?: string
  shareUrl?: string
  onlineCount?: number
  totalUserCount?: number
  giftUsers?: LiveGiftUser[]
  subCount?: number
}

declare interface LiveStreamUrl {
  url: string
  quality: string
  format: string
}

declare type LiveMonitorEventType = 'live_start' | 'live_end' | 'error' | 'monitor_started' | 'monitor_stopped' | 'data_snapshot'

declare interface LiveMonitorEvent {
  type: LiveMonitorEventType
  targetId: string
  timestamp: number
  data?: LiveStatusInfo
  error?: string
}

declare interface LiveTrafficStats {
  totalPV: number
  feedPV: number
  feedRatio: number
  squarePV: number
  squareRatio: number
  searchPV: number
  searchRatio: number
  videoPV: number
  videoRatio: number
  otherPV: number
  otherRatio: number
}

declare interface LiveConversionStats {
  uvValue: number
  fanGMVRatio: number
  fanBuyerCount: number
  avgOrderPrice: number
  orderConversionRate: number
  // 扩展指标（来自 core_data / blend_trend）
  payAmt: number
  payCnt: number
  payUcnt: number
  gpm: number
  viewUv: number
  onlineUserCnt: number
  viewingRate: number
  interactionRate: number
  perCapitaViewingTime: number
  attentionRate: number
  incrFansCnt: number
  commentCnt: number
  newPayAmt: number
}

declare interface LivePaidTrafficStats {
  paidPV: number
  paidRatio: number
  cost: number
  directGMV: number
  directROI: number
  overallROI: number
}

declare interface MonitorHistoryRecord {
  id: string
  targetId: string
  platform: MonitorPlatform
  hostName: string
  startTime: number
  endTime?: number
  duration?: number
  recordingFile?: string
  dataSnapshots?: LiveRoomData[]
  tradeStats?: LiveTradeStats
  trafficStats?: LiveTrafficStats
  conversionStats?: LiveConversionStats
  paidTrafficStats?: LivePaidTrafficStats
}

declare interface LiveRoomData {
  targetId: string
  timestamp: number
  hostName: string
  roomName: string
  title: string
  platform: MonitorPlatform
  isLiving?: boolean
  viewerCount?: number
  likeCount?: number
  followerCount?: number
  giftAmount?: number
  commentCount?: number
  orderCount?: number
  startTime?: number
  products?: LiveProductData[]
  streamUrls?: LiveStreamUrl[]
  roomId?: string
  shortId?: string
  statusCode?: number
  userAvatarUrl?: string
  shareUrl?: string
  onlineCount?: number
  totalUserCount?: number
  giftUsers?: LiveGiftUser[]
  subCount?: number
}

declare interface WSRealtimeEvent {
  targetId: string
  roomNum: string
  hostName: string
  platform: MonitorPlatform
  onlineCount: number
  startTime?: number
  audienceCount?: number
  likeCount?: number
  followCount?: number
  messages: WSRealtimeMessage[]
}

declare type WSRealtimeMessageType = 'chat' | 'gift' | 'like' | 'welcome' | 'follow' | 'system'

declare interface WSRealtimeMessage {
  type: WSRealtimeMessageType
  user?: { id: string; name: string; avatar?: string }
  content?: string
  count?: number
  giftName?: string
  giftCount?: number
  timestamp: number
}

declare interface LiveProductData {
  id: string
  name: string
  price: number
  sales?: number
  coverUrl?: string
  marketPrice?: number
  status?: number
}

declare interface ProductSaleStat {
  productId: string
  productTitle: string
  price: number
  quantity: number
  amount: number
  paidQuantity: number
  paidAmount: number
}

declare interface LiveTradeStats {
  totalOrders: number
  paidOrders: number
  totalGMV: number
  paidGMV: number
  productStats: ProductSaleStat[]
  orders: LiveOrderMessage[]
}

// ========== 录制管理相关类型 ==========

declare type RecordingStatus = 'recording' | 'stopped' | 'error'

declare interface RecordingTask {
  id: string
  targetId: string
  platform: MonitorPlatform
  hostName: string
  status: RecordingStatus
  startTime: number
  duration: number
  fileSize: number
  outputPath: string
  streamUrl: string
  error?: string
}

declare interface RecordingFile {
  id: string
  fileName: string
  filePath: string
  platform: MonitorPlatform
  hostName: string
  startTime: number
  endTime: number
  duration: number
  fileSize: number
  format: string
  resolution?: string
}

declare interface RecordingConfig {
  outputDir: string
  autoRecord: boolean
  segmentDuration: number
  maxRetentionDays: number
  format: 'flv' | 'mp4' | 'ts'
  quality: 'best' | 'medium' | 'low'
}

declare interface WhisperSegment {
  startMs: number
  endMs: number
  text: string
}

declare interface WhisperResult {
  fullText: string
  segments: WhisperSegment[]
  durationMs: number
}

declare interface TranscriptionProgress {
  status: 'transcribing' | 'done' | 'failed'
  progress: number
  message: string
}

declare interface VideoTaskData {
  id: string
  recordingId: string
  fileId: string | null
  historyId: string | null
  targetId: string | null
  mode: 'data_only' | 'video_full'
  status: 'pending' | 'processing' | 'done' | 'failed'
  progress: number
  errorMessage: string | null
  reviewId: string | null
  startedAt: number | null
  completedAt: number | null
  createdAt: number
  updatedAt: number
}

declare interface MonitorConfig {
  /** 直播监控检测间隔（秒） */
  liveCheckInterval: number
  /** 内容监测检测间隔（秒） */
  contentCheckInterval: number
}
