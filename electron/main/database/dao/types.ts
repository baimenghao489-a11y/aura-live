export interface MonitorHistoryRow {
  id: string
  targetId: string
  platform: string
  hostName: string
  startTime: number
  endTime: number | null
  durationSeconds: number | null
  status: string
  recordingFile: string | null
  hasTradeData: number
  hasTrafficData: number
  createdAt: number
}

export interface TradeStatsRow {
  id: string
  historyId: string
  totalOrders: number
  paidOrders: number
  totalGMV: number
  paidGMV: number
  productStats: string | null
  ordersJson: string | null
  createdAt: number
}

export interface TrafficStatsRow {
  id: string
  historyId: string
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
  createdAt: number
}

export interface LiveRoomSnapshotRow {
  id: string
  targetId: string
  timestamp: number
  viewerCount: number | null
  likeCount: number | null
  followerCount: number | null
  giftAmount: number | null
  commentCount: number | null
  orderCount: number | null
  onlineCount: number | null
  totalUserCount: number | null
  rawData: string | null
  createdAt: number
}

export interface LiveReviewRow {
  id: string
  historyId: string
  targetId: string
  accountId: string | null
  summaryJson: string
  overview: string
  highlights: string
  highlightMoments: string
  improvements: string
  suggestions: string
  metricsTable: string
  notes: string | null
  tags: string | null
  notifyChannels: string | null
  promptTokens: number | null
  completionTokens: number | null
  totalTokens: number | null
  modelUsed: string | null
  createdAt: number
  updatedAt: number
}
