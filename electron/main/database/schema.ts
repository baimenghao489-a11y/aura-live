import { sqliteTable, text, integer, real, uniqueIndex, index } from 'drizzle-orm/sqlite-core'

export const accounts = sqliteTable('accounts', {
  id: text('id').primaryKey(),
  platform: text('platform').notNull(),
  accountName: text('account_name').notNull(),
  avatarUrl: text('avatar_url'),
  cookieEncrypted: text('cookie_encrypted'),
  status: text('status').notNull().default('active'),
  tags: text('tags'),
  contentStyle: text('content_style'),
  createdAt: integer('created_at').notNull(),
  updatedAt: integer('updated_at').notNull(),
}, (table) => [
  index('idx_accounts_platform').on(table.platform),
  index('idx_accounts_status').on(table.status),
])

export const monitorTargets = sqliteTable('monitor_targets', {
  id: text('id').primaryKey(),
  accountId: text('account_id'),
  platform: text('platform').notNull(),
  url: text('url').notNull(),
  hostName: text('host_name').notNull(),
  alias: text('alias'),
  intervalSeconds: integer('interval_seconds').notNull().default(30),
  enableRecording: integer('enable_recording').notNull().default(0),
  tags: text('tags'),
  isRunning: integer('is_running').notNull().default(0),
  notifyLiveStart: integer('notify_live_start').notNull().default(0),
  notifyLiveEnd: integer('notify_live_end').notNull().default(0),
  notifyReview: integer('notify_review').notNull().default(0),
  createdAt: integer('created_at').notNull(),
  updatedAt: integer('updated_at').notNull(),
}, (table) => [
  index('idx_targets_account').on(table.accountId),
  index('idx_targets_platform').on(table.platform),
])

export const monitorHistory = sqliteTable('monitor_history', {
  id: text('id').primaryKey(),
  targetId: text('target_id').notNull(),
  platform: text('platform').notNull(),
  hostName: text('host_name').notNull(),
  startTime: integer('start_time').notNull(),
  endTime: integer('end_time'),
  durationSeconds: integer('duration_seconds'),
  status: text('status').notNull().default('ended'),
  recordingFile: text('recording_file'),
  hasTradeData: integer('has_trade_data').notNull().default(0),
  hasTrafficData: integer('has_traffic_data').notNull().default(0),
  createdAt: integer('created_at').notNull(),
}, (table) => [
  index('idx_history_target').on(table.targetId),
  index('idx_history_start_time').on(table.startTime),
  index('idx_history_platform').on(table.platform),
])

export const tradeStats = sqliteTable('trade_stats', {
  id: text('id').primaryKey(),
  historyId: text('history_id').notNull().unique(),
  totalOrders: integer('total_orders').notNull().default(0),
  paidOrders: integer('paid_orders').notNull().default(0),
  totalGMV: real('total_gmv').notNull().default(0),
  paidGMV: real('paid_gmv').notNull().default(0),
  productStats: text('product_stats'),
  ordersJson: text('orders_json'),
  createdAt: integer('created_at').notNull(),
})

export const trafficStats = sqliteTable('traffic_stats', {
  id: text('id').primaryKey(),
  historyId: text('history_id').notNull().unique(),
  totalPV: integer('total_pv').notNull().default(0),
  feedPV: integer('feed_pv').notNull().default(0),
  feedRatio: real('feed_ratio').notNull().default(0),
  squarePV: integer('square_pv').notNull().default(0),
  squareRatio: real('square_ratio').notNull().default(0),
  searchPV: integer('search_pv').notNull().default(0),
  searchRatio: real('search_ratio').notNull().default(0),
  videoPV: integer('video_pv').notNull().default(0),
  videoRatio: real('video_ratio').notNull().default(0),
  otherPV: integer('other_pv').notNull().default(0),
  otherRatio: real('other_ratio').notNull().default(0),
  createdAt: integer('created_at').notNull(),
})

export const conversionStats = sqliteTable('conversion_stats', {
  id: text('id').primaryKey(),
  historyId: text('history_id').notNull().unique(),
  uvValue: real('uv_value').notNull().default(0),
  fanGMVRatio: real('fan_gmv_ratio').notNull().default(0),
  fanBuyerCount: integer('fan_buyer_count').notNull().default(0),
  avgOrderPrice: real('avg_order_price').notNull().default(0),
  orderConversionRate: real('order_conversion_rate').notNull().default(0),
  payAmt: real('pay_amt').notNull().default(0),
  payCnt: integer('pay_cnt').notNull().default(0),
  payUcnt: integer('pay_ucnt').notNull().default(0),
  gpm: real('gpm').notNull().default(0),
  viewUv: integer('view_uv').notNull().default(0),
  onlineUserCnt: integer('online_user_cnt').notNull().default(0),
  viewingRate: real('viewing_rate').notNull().default(0),
  interactionRate: real('interaction_rate').notNull().default(0),
  perCapitaViewingTime: real('per_capita_viewing_time').notNull().default(0),
  attentionRate: real('attention_rate').notNull().default(0),
  incrFansCnt: integer('incr_fans_cnt').notNull().default(0),
  commentCnt: integer('comment_cnt').notNull().default(0),
  newPayAmt: real('new_pay_amt').notNull().default(0),
  createdAt: integer('created_at').notNull(),
})

export const paidTrafficStats = sqliteTable('paid_traffic_stats', {
  id: text('id').primaryKey(),
  historyId: text('history_id').notNull().unique(),
  paidPV: integer('paid_pv').notNull().default(0),
  paidRatio: real('paid_ratio').notNull().default(0),
  cost: real('cost').notNull().default(0),
  directGMV: real('direct_gmv').notNull().default(0),
  directROI: real('direct_roi').notNull().default(0),
  overallROI: real('overall_roi').notNull().default(0),
  createdAt: integer('created_at').notNull(),
})

export const liveRoomSnapshots = sqliteTable('live_room_snapshots', {
  id: text('id').primaryKey(),
  targetId: text('target_id').notNull(),
  timestamp: integer('timestamp').notNull(),
  viewerCount: integer('viewer_count'),
  likeCount: integer('like_count'),
  followerCount: integer('follower_count'),
  giftAmount: real('gift_amount'),
  commentCount: integer('comment_count'),
  orderCount: integer('order_count'),
  onlineCount: integer('online_count'),
  totalUserCount: integer('total_user_count'),
  // 罗盘经营数据
  totalPV: integer('total_pv'),
  feedRatio: real('feed_ratio'),
  feedPV: integer('feed_pv'),
  squareRatio: real('square_ratio'),
  squarePV: integer('square_pv'),
  searchRatio: real('search_ratio'),
  searchPV: integer('search_pv'),
  videoRatio: real('video_ratio'),
  videoPV: integer('video_pv'),
  otherRatio: real('other_ratio'),
  otherPV: integer('other_pv'),
  uvValue: real('uv_value'),
  payAmt: real('pay_amt'),
  payCnt: integer('pay_cnt'),
  gpm: real('gpm'),
  avgOrderPrice: real('avg_order_price'),
  orderConversionRate: real('order_conversion_rate'),
  paidPV: integer('paid_pv'),
  paidRatio: real('paid_ratio'),
  paidCost: real('paid_cost'),
  paidDirectGMV: real('paid_direct_gmv'),
  paidDirectROI: real('paid_direct_roi'),
  paidOverallROI: real('paid_overall_roi'),
  rawData: text('raw_data'),
  createdAt: integer('created_at').notNull(),
}, (table) => [
  index('idx_snapshots_target_time').on(table.targetId, table.timestamp),
])

export const recordings = sqliteTable('recordings', {
  id: text('id').primaryKey(),
  targetId: text('target_id').notNull(),
  historyId: text('history_id'),
  hostName: text('host_name').notNull(),
  platform: text('platform').notNull(),
  streamUrl: text('stream_url').notNull(),
  status: text('status').notNull().default('recording'),
  startedAt: integer('started_at').notNull(),
  stoppedAt: integer('stopped_at'),
  durationSeconds: integer('duration_seconds'),
  errorMessage: text('error_message'),
  createdAt: integer('created_at').notNull(),
}, (table) => [
  index('idx_recordings_target').on(table.targetId),
  index('idx_recordings_history').on(table.historyId),
])

export const recordingFiles = sqliteTable('recording_files', {
  id: text('id').primaryKey(),
  recordingId: text('recording_id').notNull(),
  hostName: text('host_name').notNull().default(''),
  platform: text('platform').notNull().default('douyin'),
  startTime: integer('start_time').notNull().default(0),
  endTime: integer('end_time').notNull().default(0),
  filePath: text('file_path').notNull(),
  fileSize: integer('file_size').notNull(),
  fileFormat: text('file_format').notNull().default('mp4'),
  durationSeconds: integer('duration_seconds'),
  resolution: text('resolution'),
  ossBucket: text('oss_bucket'),
  ossKey: text('oss_key'),
  ossUrl: text('oss_url'),
  ossStatus: text('oss_status').notNull().default('local'),
  ossUploadedAt: integer('oss_uploaded_at'),
  transcription: text('transcription'),
  createdAt: integer('created_at').notNull(),
})

export const recordingMarkers = sqliteTable('recording_markers', {
  id: text('id').primaryKey(),
  recordingId: text('recording_id').notNull(),
  fileId: text('file_id').notNull(),
  timestampMs: integer('timestamp_ms').notNull(),
  type: text('type').notNull().default('manual'),
  note: text('note'),
  createdAt: integer('created_at').notNull(),
}, (table) => [
  index('idx_markers_recording').on(table.recordingId),
])

export const autoReplyRules = sqliteTable('auto_reply_rules', {
  id: text('id').primaryKey(),
  accountId: text('account_id').notNull(),
  name: text('name').notNull(),
  keywords: text('keywords').notNull(),
  matchMode: text('match_mode').notNull().default('exact'),
  replyContent: text('reply_content').notNull(),
  isEnabled: integer('is_enabled').notNull().default(1),
  priority: integer('priority').notNull().default(0),
  createdAt: integer('created_at').notNull(),
  updatedAt: integer('updated_at').notNull(),
}, (table) => [
  index('idx_rules_account').on(table.accountId),
])

export const aiProviderConfigs = sqliteTable('ai_provider_configs', {
  id: text('id').primaryKey(),
  type: text('type').notNull(),
  provider: text('provider').notNull(),
  model: text('model').notNull(),
  apiKeyEncrypted: text('api_key_encrypted').notNull(),
  baseUrl: text('base_url'),
  systemPrompt: text('system_prompt'),
  isDefault: integer('is_default').notNull().default(0),
  createdAt: integer('created_at').notNull(),
  updatedAt: integer('updated_at').notNull(),
}, (table) => [
  uniqueIndex('idx_ai_config_type').on(table.type),
])

export const chatSessions = sqliteTable('chat_sessions', {
  id: text('id').primaryKey(),
  type: text('type').notNull().default('chat'),
  title: text('title').notNull(),
  createdAt: integer('created_at').notNull(),
  updatedAt: integer('updated_at').notNull(),
}, (table) => [
  index('idx_sessions_type_time').on(table.type, table.updatedAt),
])

export const chatHistories = sqliteTable('chat_histories', {
  id: text('id').primaryKey(),
  sessionId: text('session_id').notNull(),
  type: text('type').notNull().default('chat'),
  role: text('role').notNull(),
  content: text('content').notNull(),
  provider: text('provider'),
  model: text('model'),
  tokenUsed: integer('token_used'),
  createdAt: integer('created_at').notNull(),
}, (table) => [
  index('idx_chat_session_time').on(table.sessionId, table.createdAt),
  index('idx_chat_type_time').on(table.type, table.createdAt),
])

export const liveReviews = sqliteTable('live_reviews', {
  id: text('id').primaryKey(),
  historyId: text('history_id').notNull().unique(),
  targetId: text('target_id').notNull(),
  accountId: text('account_id'),
  summaryJson: text('summary_json').notNull(),
  overview: text('overview').notNull(),
  highlights: text('highlights').notNull(),
  highlightMoments: text('highlight_moments').notNull(),
  improvements: text('improvements').notNull(),
  suggestions: text('suggestions').notNull(),
  metricsTable: text('metrics_table').notNull(),
  notes: text('notes'),
  tags: text('tags'),
  notifyChannels: text('notify_channels'),
  promptTokens: integer('prompt_tokens'),
  completionTokens: integer('completion_tokens'),
  totalTokens: integer('total_tokens'),
  modelUsed: text('model_used'),
  createdAt: integer('created_at').notNull(),
  updatedAt: integer('updated_at').notNull(),
}, (table) => [
  index('idx_reviews_history').on(table.historyId),
  index('idx_reviews_target').on(table.targetId),
  index('idx_reviews_created').on(table.createdAt),
])

export const notifyChannels = sqliteTable('notify_channels', {
  id: text('id').primaryKey(),
  name: text('name').notNull(),
  channelType: text('channel_type').notNull(),
  configJson: text('config_json').notNull(),
  isEnabled: integer('is_enabled').notNull().default(1),
  notifyOn: text('notify_on').notNull().default('live_end'),
  createdAt: integer('created_at').notNull(),
  updatedAt: integer('updated_at').notNull(),
})

export const contentMonitorTargets = sqliteTable('content_monitor_targets', {
  id: text('id').primaryKey(),
  platform: text('platform').notNull(),
  authorId: text('author_id').notNull(),
  authorName: text('author_name').notNull(),
  avatarUrl: text('avatar_url'),
  homeUrl: text('home_url'),
  checkIntervalSeconds: integer('check_interval_seconds').notNull().default(300),
  isEnabled: integer('is_enabled').notNull().default(1),
  lastCheckAt: integer('last_check_at'),
  isNotify: integer('is_notify').notNull().default(1),
  notifyScheduleTime: text('notify_schedule_time'),
  createdAt: integer('created_at').notNull(),
  updatedAt: integer('updated_at').notNull(),
}, (table) => [
  uniqueIndex('idx_cmt_platform_author').on(table.platform, table.authorId),
])

export const contentMonitorRecords = sqliteTable('content_monitor_records', {
  id: text('id').primaryKey(),
  targetId: text('target_id').notNull(),
  platform: text('platform').notNull(),
  authorId: text('author_id').notNull(),
  authorName: text('author_name').notNull(),
  contentId: text('content_id').notNull(),
  contentType: text('content_type'),
  title: text('title'),
  description: text('description'),
  contentUrl: text('content_url'),
  picUrl: text('pic_url'),
  downloadUrl: text('download_url'),
  isDownloaded: integer('is_downloaded').notNull().default(0),
  publishedAt: integer('published_at'),
  isNotified: integer('is_notified').notNull().default(0),
  createdAt: integer('created_at').notNull(),
}, (table) => [
  index('idx_cmr_target_time').on(table.targetId, table.createdAt),
  index('idx_cmr_content_uniq').on(table.targetId, table.contentId),
])

export const videoTasks = sqliteTable('video_tasks', {
  id: text('id').primaryKey(),
  recordingId: text('recording_id').notNull(),
  fileId: text('file_id'),
  historyId: text('history_id'),
  targetId: text('target_id'),
  mode: text('mode').notNull().default('data_only'),
  status: text('status').notNull().default('pending'),
  progress: integer('progress').notNull().default(0),
  errorMessage: text('error_message'),
  reviewId: text('review_id'),
  startedAt: integer('started_at'),
  completedAt: integer('completed_at'),
  createdAt: integer('created_at').notNull(),
  updatedAt: integer('updated_at').notNull(),
}, (table) => [
  index('idx_vt_recording').on(table.recordingId),
  index('idx_vt_history').on(table.historyId),
  index('idx_vt_status').on(table.status),
])

export const videoClips = sqliteTable('video_clips', {
  id: text('id').primaryKey(),
  recordingFileId: text('recording_file_id').notNull(),
  historyId: text('history_id'),
  startMs: integer('start_ms').notNull(),
  endMs: integer('end_ms').notNull(),
  durationMs: integer('duration_ms').notNull(),
  videoPath: text('video_path').notNull(),
  coverPath: text('cover_path'),
  heatScore: integer('heat_score').notNull().default(0),
  highlightType: text('highlight_type'),
  aiTitle: text('ai_title'),
  aiDescription: text('ai_description'),
  aiTags: text('ai_tags'),
  status: text('status').notNull().default('generated'),
  createdAt: integer('created_at').notNull(),
  updatedAt: integer('updated_at').notNull(),
}, (table) => [
  index('idx_vc_recording_file').on(table.recordingFileId),
  index('idx_vc_history').on(table.historyId),
  index('idx_vc_status').on(table.status),
])
