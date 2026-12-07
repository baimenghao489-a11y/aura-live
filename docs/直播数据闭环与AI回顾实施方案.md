# 直播数据闭环与 AI 回顾实施方案

文档版本：V1.0
编制日期：2026年5月29日

---

## 一、方案概述

### 1.1 目标

实现直播数据的完整闭环：从直播数据采集 → 存储 → AI 分析 → 总结输出 → 多渠道通知，形成"每场直播自动生成回顾报告"的自动化能力。

### 1.2 闭环全景图

```
┌─────────────────────────────────────────────────────────────────────┐
│                        直播进行中                                    │
│  ┌─────────────────┐  ┌─────────────────┐  ┌───────────────────┐   │
│  │ DouyinDetector   │  │ CompassListener  │  │ RecordingManager  │   │
│  │ (API + WS 采集)  │  │ (罗盘数据拦截)   │  │ (FFmpeg 录制)     │   │
│  │                  │  │                  │  │                   │   │
│  │ ├─ 观看/点赞      │  │ ├─ 实时订单      │  │ ├─ 自动录制       │   │
│  │ ├─ 弹幕/互动      │  │ ├─ 流量来源      │  │ └─ 手动录制       │   │
│  │ ├─ 礼物/关注      │  │ ├─ UV价值       │  │                   │   │
│  │ └─ 实时快照       │  │ └─ 转化数据      │  │                   │   │
│  └────────┬─────────┘  └────────┬─────────┘  └────────┬──────────┘   │
│           │                     │                      │              │
└───────────┼─────────────────────┼──────────────────────┼──────────────┘
            │                     │                      │
            ▼                     ▼                      ▼
┌─────────────────────────────────────────────────────────────────────┐
│                        下播事件 (live_end)                            │
│                                                                     │
│  1. 汇总所有数据 → 写入 SQLite 数据库                                │
│  2. 调用 AI 生成直播回顾总结                                          │
│  3. 数据驱动识别高光时刻                                              │
│  4. 通过多渠道推送通知                                                │
└─────────────────────────────────────────────────────────────────────┘
            │
            ▼
┌─────────────────────────────────────────────────────────────────────┐
│                       直播回顾呈现                                    │
│                                                                     │
│  ┌────────────────────────────────────────────────────────────────┐  │
│  │  AI 总结报告                                                    │  │
│  │  ├─ 本场概览（2-3句概括）                                       │  │
│  │  ├─ 数据亮点（流量/转化/商品）                                  │  │
│  │  ├─ 高光时刻（在线峰值/互动爆发/转化高峰）                       │  │
│  │  ├─ 待改进点（流量低谷/转化下降）                               │  │
│  │  ├─ 优化建议（可执行改进方案）                                  │  │
│  │  └─ 核心指标（数据汇总表格）                                    │  │
│  ├────────────────────────────────────────────────────────────────┤  │
│  │  数据看板                                                        │  │
│  │  ├─ 实时在线趋势图                                               │  │
│  │  ├─ 流量来源占比图                                               │  │
│  │  ├─ 订单/GMV 趋势图                                             │  │
│  │  └─ 商品销售排行                                                │  │
│  ├────────────────────────────────────────────────────────────────┤  │
│  │  高光片段                                                        │  │
│  │  ├─ 数据驱动标记的精彩时刻                                       │  │
│  │  └─ 对应录制视频时间戳跳转                                       │  │
│  ├────────────────────────────────────────────────────────────────┤  │
│  │  多场次对比                                                      │  │
│  │  ├─ 同主播横向对比                                               │  │
│  │  └─ 核心指标趋势变化                                             │  │
│  └────────────────────────────────────────────────────────────────┘  │
└─────────────────────────────────────────────────────────────────────┘
            │
            ▼
┌─────────────────────────────────────────────────────────────────────┐
│                        多渠道通知推送                                  │
│                                                                     │
│  ┌──────────┐  ┌──────────┐  ┌──────────┐  ┌──────────────────┐   │
│  │  微信     │  │  飞书     │  │  钉钉     │  │  企业微信        │   │
│  │ (群机器人) │  │ (Webhook) │  │ (Webhook) │  │ (群机器人)       │   │
│  └──────────┘  └──────────┘  └──────────┘  └──────────────────┘   │
│  ┌──────────┐  ┌──────────┐  ┌────────────────────────────────┐   │
│  │  Telegram │  │ 邮件     │  │  自定义 Webhook               │   │
│  └──────────┘  └──────────┘  └────────────────────────────────┘   │
└─────────────────────────────────────────────────────────────────────┘
```

---

## 二、分阶段实施计划

### 第一阶段：数据库落地

#### 2.1 目标

将现有 JSON 文件存储迁移到 SQLite 数据库，为后续查询和分析奠定基础。

#### 2.2 技术选型

| 组件 | 选择 | 理由 |
|------|------|------|
| 数据库 | SQLite（better-sqlite3） | 嵌入式，零运维，桌面应用首选 |
| ORM | Drizzle ORM | 类型安全，轻量，迁移工具完善 |

#### 2.3 实施任务

| 序号 | 任务 | 内容 | 预估工时 |
|------|------|------|---------|
| 1.1 | 安装依赖 | `better-sqlite3` + `drizzle-orm` + `drizzle-kit` | 1h |
| 1.2 | 编写 schema | 所有表结构定义（参考已有设计文档） | 3h |
| 1.3 | 数据库初始化 | 建表 + 迁移工具 | 2h |
| 1.4 | DAO 层实现 | 各表的 CRUD 操作封装 | 4h |
| 1.5 | 数据迁移 | JSON → DB 迁移脚本 | 2h |
| 1.6 | 替换存储逻辑 | MonitorManager 等模块的 JSON 读写替换为 DB 操作 | 4h |

#### 2.4 涉及文件

- `electron/main/database/schema.ts` - 数据库表结构定义
- `electron/main/database/init.ts` - 数据库初始化
- `electron/main/database/dao/` - 数据访问层
- `electron/main/monitor/MonitorManager.ts` - 替换 JSON 存储逻辑

---

### 第二阶段：AI 直播回顾生成

#### 3.1 目标

在下播后自动触发 AI 分析，基于采集的结构化数据生成完整的直播回顾总结。

#### 3.2 数据输入格式

```typescript
interface LiveReviewInput {
  // 基础信息
  hostName: string
  startTime: number
  endTime: number
  duration: number

  // 实时互动数据（来自 DouyinDetector WS）
  peakViewers: number
  avgViewers: number
  totalLikes: number
  totalComments: number
  totalGifts: number
  totalFollows: number
  commentKeywords: string[]     // 弹幕高频词（词频分析）
  timelineEvents: TimelineEvent[] // 时间线事件

  // 经营数据（来自罗盘）
  tradeStats: LiveTradeStats
  trafficStats: LiveTrafficStats
  conversionStats: LiveConversionStats

  // 商品表现
  productPerformance: ProductStat[]

  // 历史对比（可选）
  lastSession?: LiveReviewSummary  // 上场数据，用于对比
}
```

#### 3.3 Prompt 模板

```
你是一个专业的直播运营分析师。请根据以下直播数据，生成一份结构化的直播回顾总结。

## 直播基本信息
- 主播：{hostName}
- 开播时间：{startTime} - {endTime}
- 直播时长：{duration}

## 核心数据
{coreMetrics}

## 流量来源分析
{trafficBreakdown}

## 商品表现
{productPerformance}

## 弹幕热词
{commentHighlights}

## 与上场对比
{lastSessionComparison}

---

请按以下结构输出总结：

### 一、本场概览
用2-3句话概括本场直播的整体表现，突出最核心的亮点或问题。

### 二、数据亮点
- 📊 流量方面：哪些渠道表现突出，流量高峰出现在什么时段
- 💰 转化方面：GMV/UV价值表现，客单价水平
- 🎯 商品方面：哪些商品表现优异，转化率如何

### 三、高光时刻
结合在线人数变化和弹幕互动数据，列出本场直播的关键节点：
1. 时间点 → 事件描述 → 数据表现
2. 时间点 → 事件描述 → 数据表现
3. ...

### 四、待改进点
分析数据中暴露的短板：
- 流量低谷期：什么时段？可能原因？
- 转化薄弱：哪个环节转化率偏低？
- 商品表现：是否有商品讲解后转化不理想？

### 五、优化建议
基于数据给出具体的、可执行的改进建议：
- 话术优化方向
- 商品讲解节奏建议
- 流量运营建议

### 六、核心指标
| 指标 | 本场数值 | 上场对比 | 说明 |
|------|---------|---------|------|
| GMV | ¥xxx | ↑/↓ x% | |
| UV价值 | x.x | ↑/↓ x% | |
| 订单数 | xxx | ↑/↓ x% | |
| ... | ... | ... | ... |
```

#### 3.4 数据库新增表

```sql
CREATE TABLE live_reviews (
  id              TEXT PRIMARY KEY,
  history_id      TEXT NOT NULL UNIQUE,   -- 关联直播场次
  target_id       TEXT NOT NULL,          -- 关联监控目标
  account_id      TEXT,                   -- 关联账号

  -- AI 生成的 JSON 总结
  summary_json    TEXT NOT NULL,          -- 完整 AI 总结 JSON
  overview        TEXT NOT NULL,          -- 本场概览
  highlights      TEXT NOT NULL,          -- 数据亮点
  highlight_moments TEXT NOT NULL,        -- 高光时刻（JSON 数组）
  improvements    TEXT NOT NULL,          -- 待改进点
  suggestions     TEXT NOT NULL,          -- 优化建议
  metrics_table   TEXT NOT NULL,          -- 核心指标（JSON）

  -- 自定义备注
  notes           TEXT,                   -- 用户手动补充的备注
  tags            TEXT,                   -- 用户自定义标签

  -- 通知状态
  notify_channels TEXT,                   -- 已通知的渠道 JSON 数组

  -- Token 消耗追踪
  prompt_tokens   INTEGER,
  completion_tokens INTEGER,
  total_tokens    INTEGER,
  model_used      TEXT,                   -- 使用的 AI 模型

  created_at      INTEGER NOT NULL,
  updated_at      INTEGER NOT NULL,
  FOREIGN KEY (history_id) REFERENCES monitor_history(id) ON DELETE CASCADE,
  FOREIGN KEY (target_id) REFERENCES monitor_targets(id) ON DELETE CASCADE
);

CREATE INDEX idx_reviews_history ON live_reviews(history_id);
CREATE INDEX idx_reviews_target ON live_reviews(target_id);
CREATE INDEX idx_reviews_created ON live_reviews(created_at DESC);
```

#### 3.5 实施任务

| 序号 | 任务 | 内容 | 预估工时 |
|------|------|------|---------|
| 2.1 | 实现 ReviewGenerator | 封装 AI 调用逻辑，组装 Prompt + 解析响应 | 4h |
| 2.2 | 新增 live_reviews 表 | schema + DAO | 1h |
| 2.3 | live_end 自动触发 | 在 MonitorManager.handleEvent 中接入 | 2h |
| 2.4 | 实现 Highlighter 模块 | 基于快照数据自动识别高光时刻 | 3h |
| 2.5 | 测试和调优 Prompt | 多场次测试，调整 Prompt 效果 | 3h |

#### 3.6 核心模块设计

```
electron/main/review/
├── ReviewGenerator.ts      -- AI 总结生成器
│   ├── generateReview(input) → AI 调用 + 响应解析
│   ├── buildPrompt(input) → 组装结构化 Prompt
│   └── parseResponse(raw) → 解析 AI 返回的 Markdown
│
├── Highlighter.ts           -- 高光时刻识别器
│   ├── findPeakViewers(snapshots) → 在线峰值时间点
│   ├── findCommentBursts(snapshots) → 弹幕爆发点
│   ├── findOrderPeaks(orders) → 订单高峰
│   └── findGiftPeaks(messages) → 礼物高峰
│
├── CommentAnalyzer.ts       -- 弹幕分析器
│   ├── extractKeywords(comments) → 弹幕热词提取
│   └── analyzeSentiment(comments) → 情感分析（可选）
│
├── Comparer.ts              -- 多场次对比器
│   └── compareSessions(current, previous) → 变化分析
│
└── index.ts                 -- 导出
```

---

### 第三阶段：高光片段识别

#### 4.1 方案选型

采用**数据驱动方案**优先，不依赖视频分析即可实现高光识别。后续可按需升级到视频内容分析。

#### 4.2 数据驱动高光识别规则

| 高光类型 | 识别规则 | 数据来源 |
|---------|---------|---------|
| 人气高峰 | `viewerCount` 达到直播期间 Top 3 | `live_room_snapshots` |
| 互动爆发 | `commentCount` 较前 5 分钟增长 > 200% | `live_room_snapshots` |
| 转化高峰 | 单位时间内 `orderCount` 峰值 | `trade_stats.orders` 时间戳 |
| 付费高潮 | `giftAmount` 达到直播期间 Top 3 | WS gift 消息 |
| 流量脉冲 | `totalUserCount` 短时间内暴增 | `live_room_snapshots` |
| 商品爆发 | 某商品上架后订单激增 | 商品弹窗时间 + `orders` 时间戳 |

#### 4.3 高光输出格式

```typescript
interface HighlightMoment {
  type: 'peak_viewers' | 'comment_burst' | 'order_peak' | 'gift_peak' | 'traffic_spike'
  title: string              // 如 "人气高峰 - 爆款A讲解"
  timestamp: number          // 发生时间戳
  duration: number           // 持续时长（秒）
  metrics: {
    label: string
    value: string | number
    change?: string           // 变化幅度
  }[]
  description: string        // AI 生成的事件描述
  recordingOffset?: number   // 录制视频中的偏移时间（秒）→ 用于回放定位
}
```

#### 4.4 视频内容分析（进阶方案）

| 技术 | 用途 | 实现方式 | 成本 |
|------|------|---------|------|
| **Whisper** | 语音转文字 | 本地 FFmpeg 提取音频 + Whisper.cpp | 免费，本地运行 |
| **OpenAI Whisper API** | 语音转文字 | 直接调用 API | 按分钟计费 |
| **FFmpeg 场景检测** | 视频场景切分 | FFmpeg scene detect | 免费 |
| **阿里云/腾讯云 VOD AI** | 画面标签/OCR | 云 API | 按量计费 |

**推荐路径：** 先实施数据驱动方案（0 成本、快速上线），后续按需接入 Whisper 做话术分析。

---

### 第四阶段：直播回顾页面

#### 5.1 页面结构

在现有 [MonitorHistoryDetail.tsx](file:///d:/ai/code/oba-live-tool/src/pages/Monitor/MonitorHistoryDetail.tsx) 基础上扩展，新增 Tab 切换：

| Tab | 内容 | 技术实现 |
|-----|------|---------|
| AI 总结 | 展示 AI 生成的完整回顾报告 | Markdown 渲染 + 结构化卡片 |
| 数据看板 | 实时在线/订单/流量趋势图 | Canvas/SVG 图表组件 |
| 高光片段 | 高光时刻列表 + 录制定位 | 时间线组件 + 视频跳转 |
| 对比分析 | 多场次数据横向对比 | 对比图表 |

#### 5.2 图表组件选型

| 方案 | 优点 | 缺点 |
|------|------|------|
| Recharts | React 原生，声明式 API | 包体积较大 |
| 原生 Canvas | 轻量，高性能 | 开发成本高 |
| ECharts | 图表类型丰富，成熟 | 包体积大 |

**推荐：Recharts**（已有的 `recharts` 依赖可以与 React 良好配合）。

#### 5.3 实施任务

| 序号 | 任务 | 内容 | 预估工时 |
|------|------|------|---------|
| 4.1 | 改造详情页 | 增加 Tab 切换布局 | 3h |
| 4.2 | AI 总结 Tab | Markdown 渲染 + 结构化展示 | 3h |
| 4.3 | 数据看板 Tab | 趋势图 + 占比图 + 排行 | 4h |
| 4.4 | 高光片段 Tab | 时间线 + 录制跳转 | 3h |
| 4.5 | 对比分析 Tab | 多场次对比图表 | 3h |

---

### 第五阶段：多渠道通知推送

#### 6.1 需求说明

每场直播结束后，AI 生成的回顾总结应通过用户配置的渠道自动推送，让用户随时随地获取直播复盘信息。

#### 6.2 支持渠道

| 渠道 | 协议 | 能力 | 是否需要配置 |
|------|------|------|-------------|
| **微信（群机器人）** | Webhook（企业微信机器人） | 发送图文消息 | 需要 Webhook URL |
| **飞书（群机器人）** | Webhook（飞书 Bot） | 发送富文本/卡片消息 | 需要 Webhook URL |
| **钉钉（群机器人）** | Webhook（钉钉 Bot） | 发送 Markdown 消息 | 需要 Webhook URL |
| **企业微信（应用消息）** | 企业微信 API | 发送应用消息到个人 | 需要 CorpID/Secret/AgentID |
| **Telegram** | Bot API | 发送 Markdown 消息 | 需要 Bot Token + Chat ID |
| **邮件** | SMTP | 发送 HTML 邮件 | 需要 SMTP 配置 |
| **自定义 Webhook** | HTTP POST | 发送 JSON 数据 | 需要 URL + 可选自定义格式 |

#### 6.3 数据库新增表

```sql
CREATE TABLE notify_channels (
  id              TEXT PRIMARY KEY,
  name            TEXT NOT NULL,              -- 渠道名称（用户自定义）
  channel_type    TEXT NOT NULL,              -- 'wechat_bot' | 'feishu_bot' | 'dingtalk_bot' | 'wecom_app' | 'telegram_bot' | 'email' | 'custom_webhook'
  config_json     TEXT NOT NULL,              -- 渠道配置 JSON
  is_enabled      INTEGER NOT NULL DEFAULT 1, -- 启用/禁用
  notify_on       TEXT NOT NULL DEFAULT 'live_end',  -- 触发时机：'live_end' | 'scheduled'
  created_at      INTEGER NOT NULL,
  updated_at      INTEGER NOT NULL
);
```

各渠道 `config_json` 配置格式：

```typescript
// 企业微信机器人
interface WechatBotConfig {
  webhookUrl: string
  mentionAll?: boolean       // 是否 @所有人
}

// 飞书机器人
interface FeishuBotConfig {
  webhookUrl: string
  title?: string             // 自定义消息标题
}

// 钉钉机器人
interface DingtalkBotConfig {
  webhookUrl: string
  secret?: string            // 加签密钥（可选）
}

// 企业微信应用消息
interface WecomAppConfig {
  corpId: string
  agentId: string
  secret: string
  toUser: string             // 接收人（@all 或 userid）
}

// Telegram Bot
interface TelegramBotConfig {
  botToken: string
  chatId: string
}

// 邮件
interface EmailConfig {
  smtpHost: string
  smtpPort: number
  smtpUser: string
  smtpPass: string
  from: string
  to: string[]                // 接收人列表
  useSSL?: boolean
}

// 自定义 Webhook
interface CustomWebhookConfig {
  url: string
  method?: 'POST' | 'PUT'
  headers?: Record<string, string>
  template?: string           // JSON 模板，支持变量替换
}
```

#### 6.4 通知消息格式

各渠道推送内容示例：

**📱 飞书/钉钉/企业微信卡片消息：**

```
┌──────────────────────────────────────┐
│ 📊 直播回顾 · {主播名}               │
│                                      │
│ 🎯 本场概览                          │
│ {overview}                           │
│                                      │
│ 💰 GMV：¥{gmv}   UV：{uv}           │
│ 📦 订单：{orders}   观看：{viewers}  │
│                                      │
│ ✨ 高光时刻                          │
│ • {highlight_1}                      │
│ • {highlight_2}                      │
│                                      │
│ 💡 优化建议                          │
│ {suggestion}                         │
│                                      │
│ 🔗 查看完整报告：{detail_url}        │
│ 📅 {date}                            │
└──────────────────────────────────────┘
```

**📧 邮件格式：**

```
主题: 📊 [直播回顾] {主播名} - {日期}

本场概览:
{overview}

核心数据:
├─ GMV: ¥{gmv} (较上场 ↑/↓ x%)
├─ UV价值: {uv}
├─ 订单数: {orders}
├─ 最高在线: {peakViewers}
└─ 新增关注: {follows}

优化建议:
{suggestion}

查看完整报告: {detail_url}
```

#### 6.5 架构设计

```
electron/main/notifier/
├── NotifierManager.ts         -- 通知管理器
│   ├── dispatch(channel, payload) → 根据渠道类型分发
│   ├── notifyAll(payload) → 通知所有启用渠道
│   └── notify(channelId, payload) → 通知指定渠道
│
├── channels/                   -- 各渠道实现
│   ├── BaseChannel.ts          -- 渠道基类
│   ├── WechatBotChannel.ts     -- 企业微信机器人
│   ├── FeishuBotChannel.ts     -- 飞书机器人
│   ├── DingtalkChannel.ts      -- 钉钉机器人
│   ├── WecomAppChannel.ts      -- 企业微信应用
│   ├── TelegramChannel.ts      -- Telegram Bot
│   ├── EmailChannel.ts         -- 邮件
│   └── CustomWebhookChannel.ts -- 自定义 Webhook
│
├── formatters/                 -- 消息格式化
│   ├── IFormatter.ts           -- 格式化接口
│   ├── CardFormatter.ts        -- 卡片消息格式
│   ├── MarkdownFormatter.ts    -- Markdown 格式
│   └── EmailFormatter.ts       -- HTML 邮件格式
│
└── NotifySettingsPage.tsx      -- 前端配置页面
```

#### 6.6 通知流程

```
live_end 触发
  ↓
ReviewGenerator 生成回顾总结
  ↓
保存到 live_reviews 表
  ↓
NotifierManager.notifyAll(review)
  ├── 遍历所有启用的 notify_channels
  ├── 根据 channel_type 选择对应 Channel
  ├── 调用 formatter 格式化消息
  ├── 发送请求到目标 Webhook/API
  ├── 记录发送结果
  └── 更新 live_reviews.notify_channels（已通知渠道列表）
```

#### 6.7 消息格式适配

| 渠道 | 消息格式 | 限制 |
|------|---------|------|
| 企业微信机器人 | Markdown | 4096 字节 |
| 飞书机器人 | 富文本/卡片 | 卡片消息更灵活 |
| 钉钉机器人 | Markdown | 20000 字节 |
| Telegram | Markdown/HTML | 4096 字符 |
| 邮件 | HTML | 无限制 |
| 自定义 Webhook | JSON | 自定义 |

---

### 第六阶段：多场次对比分析

#### 7.1 目标

对同一主播的多场直播进行横向对比，展示核心指标的趋势变化。

#### 7.2 对比维度

| 维度 | 指标 | 展示方式 |
|------|------|---------|
| 流量趋势 | 观看人数、流量渠道占比变化 | 折线图/堆叠图 |
| 转化趋势 | GMV、UV价值、转化率变化 | 折线图 |
| 商品表现 | 热销商品变化、客单价趋势 | 柱状图 |
| 互动趋势 | 点赞/评论/关注/礼物变化 | 折线图 |
| 时长趋势 | 直播时长、开播时间偏好 | 柱状图 |

---

## 三、实施路线图

### 3.1 阶段优先级

```
优先级                阶段                     依赖
─────────────────────────────────────────────────────
🔴 高   第一阶段：数据库落地              无
🔴 高   第二阶段：AI 直播回顾生成         依赖第一阶段
🔴 高   第五阶段：多渠道通知推送          依赖第二阶段
🟡 中   第四阶段：直播回顾页面改造         依赖第一、二阶段
🟡 中   第三阶段：高光片段识别            依赖第一阶段
🟢 低   第六阶段：多场次对比分析          依赖第一、四阶段
```

### 3.2 预估工时总览

| 阶段 | 内容 | 预估工时 |
|------|------|---------|
| 第一阶段 | 数据库落地 | 1-2 周 |
| 第二阶段 | AI 直播回顾生成 | 1-2 周 |
| 第三阶段 | 高光片段识别 | 1 周 |
| 第四阶段 | 直播回顾页面 | 1 周 |
| 第五阶段 | 多渠道通知推送 | 1 周 |
| 第六阶段 | 多场次对比分析 | 1 周 |
| **合计** | | **6-9 周** |

### 3.3 关键依赖关系

```
第一阶段 ──→ 第二阶段 ──→ 第五阶段
   │              │
   └──→ 第三阶段 ──┘
   │
   └──→ 第四阶段 ←──── 第六阶段
```

---

## 四、涉及文件清单

### 新增文件

```
electron/main/database/
├── schema.ts                    -- Drizzle ORM 表结构定义
├── init.ts                      -- 数据库初始化
└── dao/
    ├── monitorTargetDao.ts       -- 监控目标 DAO
    ├── monitorHistoryDao.ts      -- 监控历史 DAO
    ├── tradeStatsDao.ts          -- 交易数据 DAO
    ├── trafficStatsDao.ts        -- 流量数据 DAO
    ├── conversionStatsDao.ts     -- 转化数据 DAO
    ├── liveReviewDao.ts          -- 直播回顾 DAO
    └── notifyChannelDao.ts       -- 通知渠道 DAO

electron/main/review/
├── index.ts                     -- 导出
├── ReviewGenerator.ts           -- AI 总结生成器
├── Highlighter.ts               -- 高光识别器
├── CommentAnalyzer.ts           -- 弹幕分析器
└── Comparer.ts                  -- 多场次对比器

electron/main/notifier/
├── NotifierManager.ts           -- 通知管理器
├── channels/
│   ├── BaseChannel.ts
│   ├── WechatBotChannel.ts
│   ├── FeishuBotChannel.ts
│   ├── DingtalkChannel.ts
│   ├── WecomAppChannel.ts
│   ├── TelegramChannel.ts
│   ├── EmailChannel.ts
│   └── CustomWebhookChannel.ts
├── formatters/
│   ├── IFormatter.ts
│   ├── CardFormatter.ts
│   ├── MarkdownFormatter.ts
│   └── EmailFormatter.ts
└── ipc.ts                       -- IPC 通道

src/pages/LiveReview/            -- 直播回顾页面
├── index.tsx                    -- 回顾详情页
├── components/
│   ├── AISummaryTab.tsx         -- AI 总结 Tab
│   ├── DashboardTab.tsx         -- 数据看板 Tab
│   ├── HighlightsTab.tsx        -- 高光片段 Tab
│   └── CompareTab.tsx           -- 对比分析 Tab
└── hooks/
    └── useLiveReview.ts         -- 回顾数据 Hook

src/pages/Settings/
├── NotifyChannels.tsx           -- 通知渠道配置
└── components/
    └── ChannelConfigDialog.tsx  -- 渠道配置对话框

shared/ipcChannels.ts            -- 新增 IPC 通道定义
```

### 改造文件

```
electron/main/monitor/MonitorManager.ts    -- 替换 JSON 存储 + live_end 触发回顾生成
electron/main/services/AIChatServices.ts   -- 复用已有 AI 服务
src/pages/Monitor/MonitorHistoryDetail.tsx -- 增加回顾 Tab
src/hooks/useMonitor.ts                   -- 扩展数据获取
src/router/index.tsx                       -- 添加新路由
electron/main/ipc/index.ts                 -- 注册新 IPC
shared/electron-api.d.ts                   -- 类型定义补充
```

---

## 五、关键技术要点

### 5.1 Prompt 调优策略

1. **结构化输出**：要求 AI 按固定格式输出，便于解析
2. **数据锚定**：所有结论必须引用具体数据，避免 AI 泛泛而谈
3. **对比增强**：有历史数据时加入对比，让分析更有深度
4. **渐进式**：先出简短概览，再提供"深度分析"选项
5. **中文优化**：针对中文直播场景，使用行业术语（UV价值、GPM、转化率等）

### 5.2 Token 成本控制

| 优化策略 | 说明 | 预期效果 |
|---------|------|---------|
| 数据摘要 | 传统计数据而非完整日志 | Token 减少 80%+ |
| 限制输出长度 | max_tokens 控制 | 单次成本约 ¥0.01-0.05 |
| 缓存相似数据 | 同一主播多场次复用部分 Prompt | Token 减少 20% |
| 批处理 | 多场次合并分析 | 单场成本更低 |

### 5.3 通知重试机制

```
发送失败
  ↓
重试延迟：5s → 30s → 2min → 10min
  ↓
4 次重试均失败
  ↓
标记为失败，记录错误日志
  ↓
在通知渠道配置页面显示"上次发送失败"的告警
```

### 5.4 通知频率控制

- 单场直播结束只触发一次通知（默认）
- 支持"简要版"（仅核心数据）和"完整版"（含 AI 总结）两种模式
- 用户可选择只接收指定渠道的简要通知

---

## 六、扩展可能性

### 6.1 定时报告

- 日/周/月报：汇总多场直播数据，AI 生成阶段总结
- 自动定时推送到指定渠道

### 6.2 智能告警

- 直播中实时监测关键指标异常（如在线人数骤降）
- 通过通知渠道即时告警

### 6.3 竞品对比

- 监控竞品直播间，同维度对比分析
- 自动生成竞品分析报告

### 6.4 话术分析（需 Whisper）

- 语音转文字后分析主播话术
- 关键词密度、互动引导频率、语速等
- 生成话术优化建议
