import Database from 'better-sqlite3'
import { drizzle } from 'drizzle-orm/better-sqlite3'
import * as schema from './schema'
import { createLogger } from '#/logger'
import * as path from 'node:path'
import * as fs from 'node:fs'

const logger = createLogger('Database')

let _db: ReturnType<typeof drizzle> | null = null

export function getDatabasePath(userDataPath: string): string {
  return path.join(userDataPath, 'aura-live.db')
}

export function initDatabase(userDataPath: string) {
  if (_db) return _db

  const dbPath = getDatabasePath(userDataPath)
  const isNew = !fs.existsSync(dbPath)

  const sqlite = new Database(dbPath)
  sqlite.pragma('journal_mode = WAL')
  sqlite.pragma('foreign_keys = ON')

  _db = drizzle(sqlite, { schema })

  if (isNew) {
    logger.info('数据库文件不存在，将创建新数据库')
    createTables(sqlite)
  } else {
    logger.info('数据库文件已存在，跳过建表')
  }

  migrateDatabase(sqlite)

  logger.info(`数据库初始化完成: ${dbPath}`)
  return _db
}

function createTables(sqlite: Database.Database) {
  logger.info('开始创建数据库表...')

  sqlite.exec(`
    CREATE TABLE IF NOT EXISTS accounts (
      id TEXT PRIMARY KEY,
      platform TEXT NOT NULL,
      account_name TEXT NOT NULL,
      avatar_url TEXT,
      cookie_encrypted TEXT,
      status TEXT NOT NULL DEFAULT 'active',
      created_at INTEGER NOT NULL,
      updated_at INTEGER NOT NULL
    );

    CREATE INDEX IF NOT EXISTS idx_accounts_platform ON accounts(platform);
    CREATE INDEX IF NOT EXISTS idx_accounts_status ON accounts(status);

    CREATE TABLE IF NOT EXISTS monitor_targets (
      id TEXT PRIMARY KEY,
      account_id TEXT,
      platform TEXT NOT NULL,
      url TEXT NOT NULL,
      host_name TEXT NOT NULL,
      alias TEXT,
      interval_seconds INTEGER NOT NULL DEFAULT 30,
      enable_recording INTEGER NOT NULL DEFAULT 0,
      tags TEXT,
      is_running INTEGER NOT NULL DEFAULT 0,
      created_at INTEGER NOT NULL,
      updated_at INTEGER NOT NULL
    );

    CREATE INDEX IF NOT EXISTS idx_targets_account ON monitor_targets(account_id);
    CREATE INDEX IF NOT EXISTS idx_targets_platform ON monitor_targets(platform);

    -- 迁移：添加推送配置列（如已存在则忽略）
    ALTER TABLE monitor_targets ADD COLUMN notify_live_start INTEGER NOT NULL DEFAULT 0;
    ALTER TABLE monitor_targets ADD COLUMN notify_live_end INTEGER NOT NULL DEFAULT 0;
    ALTER TABLE monitor_targets ADD COLUMN notify_review INTEGER NOT NULL DEFAULT 0;

    CREATE TABLE IF NOT EXISTS monitor_history (
      id TEXT PRIMARY KEY,
      target_id TEXT NOT NULL,
      platform TEXT NOT NULL,
      host_name TEXT NOT NULL,
      start_time INTEGER NOT NULL,
      end_time INTEGER,
      duration_seconds INTEGER,
      status TEXT NOT NULL DEFAULT 'ended',
      recording_file TEXT,
      has_trade_data INTEGER NOT NULL DEFAULT 0,
      has_traffic_data INTEGER NOT NULL DEFAULT 0,
      created_at INTEGER NOT NULL
    );

    CREATE INDEX IF NOT EXISTS idx_history_target ON monitor_history(target_id);
    CREATE INDEX IF NOT EXISTS idx_history_start_time ON monitor_history(start_time);
    CREATE INDEX IF NOT EXISTS idx_history_platform ON monitor_history(platform);

    CREATE TABLE IF NOT EXISTS trade_stats (
      id TEXT PRIMARY KEY,
      history_id TEXT NOT NULL UNIQUE,
      total_orders INTEGER NOT NULL DEFAULT 0,
      paid_orders INTEGER NOT NULL DEFAULT 0,
      total_gmv REAL NOT NULL DEFAULT 0,
      paid_gmv REAL NOT NULL DEFAULT 0,
      product_stats TEXT,
      orders_json TEXT,
      created_at INTEGER NOT NULL
    );

    CREATE TABLE IF NOT EXISTS traffic_stats (
      id TEXT PRIMARY KEY,
      history_id TEXT NOT NULL UNIQUE,
      total_pv INTEGER NOT NULL DEFAULT 0,
      feed_pv INTEGER NOT NULL DEFAULT 0,
      feed_ratio REAL NOT NULL DEFAULT 0,
      square_pv INTEGER NOT NULL DEFAULT 0,
      square_ratio REAL NOT NULL DEFAULT 0,
      search_pv INTEGER NOT NULL DEFAULT 0,
      search_ratio REAL NOT NULL DEFAULT 0,
      video_pv INTEGER NOT NULL DEFAULT 0,
      video_ratio REAL NOT NULL DEFAULT 0,
      other_pv INTEGER NOT NULL DEFAULT 0,
      other_ratio REAL NOT NULL DEFAULT 0,
      created_at INTEGER NOT NULL
    );

    CREATE TABLE IF NOT EXISTS conversion_stats (
      id TEXT PRIMARY KEY,
      history_id TEXT NOT NULL UNIQUE,
      uv_value REAL NOT NULL DEFAULT 0,
      fan_gmv_ratio REAL NOT NULL DEFAULT 0,
      fan_buyer_count INTEGER NOT NULL DEFAULT 0,
      avg_order_price REAL NOT NULL DEFAULT 0,
      order_conversion_rate REAL NOT NULL DEFAULT 0,
      created_at INTEGER NOT NULL
    );

    CREATE TABLE IF NOT EXISTS paid_traffic_stats (
      id TEXT PRIMARY KEY,
      history_id TEXT NOT NULL UNIQUE,
      paid_pv INTEGER NOT NULL DEFAULT 0,
      paid_ratio REAL NOT NULL DEFAULT 0,
      cost REAL NOT NULL DEFAULT 0,
      direct_gmv REAL NOT NULL DEFAULT 0,
      direct_roi REAL NOT NULL DEFAULT 0,
      overall_roi REAL NOT NULL DEFAULT 0,
      created_at INTEGER NOT NULL
    );

    CREATE TABLE IF NOT EXISTS live_room_snapshots (
      id TEXT PRIMARY KEY,
      target_id TEXT NOT NULL,
      timestamp INTEGER NOT NULL,
      viewer_count INTEGER,
      like_count INTEGER,
      follower_count INTEGER,
      gift_amount REAL,
      comment_count INTEGER,
      order_count INTEGER,
      online_count INTEGER,
      total_user_count INTEGER,
      raw_data TEXT,
      created_at INTEGER NOT NULL
    );

    CREATE INDEX IF NOT EXISTS idx_snapshots_target_time ON live_room_snapshots(target_id, timestamp);

    CREATE TABLE IF NOT EXISTS recordings (
      id TEXT PRIMARY KEY,
      target_id TEXT NOT NULL,
      history_id TEXT,
      host_name TEXT NOT NULL,
      platform TEXT NOT NULL,
      stream_url TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'recording',
      started_at INTEGER NOT NULL,
      stopped_at INTEGER,
      duration_seconds INTEGER,
      error_message TEXT,
      created_at INTEGER NOT NULL
    );

    CREATE INDEX IF NOT EXISTS idx_recordings_target ON recordings(target_id);
    CREATE INDEX IF NOT EXISTS idx_recordings_history ON recordings(history_id);

    CREATE TABLE IF NOT EXISTS recording_files (
      id TEXT PRIMARY KEY,
      recording_id TEXT NOT NULL,
      file_path TEXT NOT NULL,
      file_size INTEGER NOT NULL,
      file_format TEXT NOT NULL DEFAULT 'mp4',
      duration_seconds INTEGER,
      resolution TEXT,
      oss_bucket TEXT,
      oss_key TEXT,
      oss_url TEXT,
      oss_status TEXT NOT NULL DEFAULT 'local',
      oss_uploaded_at INTEGER,
      created_at INTEGER NOT NULL
    );

    CREATE TABLE IF NOT EXISTS recording_markers (
      id TEXT PRIMARY KEY,
      recording_id TEXT NOT NULL,
      file_id TEXT NOT NULL,
      timestamp_ms INTEGER NOT NULL,
      type TEXT NOT NULL DEFAULT 'manual',
      note TEXT,
      created_at INTEGER NOT NULL
    );

    CREATE INDEX IF NOT EXISTS idx_markers_recording ON recording_markers(recording_id);

    CREATE TABLE IF NOT EXISTS auto_reply_rules (
      id TEXT PRIMARY KEY,
      account_id TEXT NOT NULL,
      name TEXT NOT NULL,
      keywords TEXT NOT NULL,
      match_mode TEXT NOT NULL DEFAULT 'exact',
      reply_content TEXT NOT NULL,
      is_enabled INTEGER NOT NULL DEFAULT 1,
      priority INTEGER NOT NULL DEFAULT 0,
      created_at INTEGER NOT NULL,
      updated_at INTEGER NOT NULL
    );

    CREATE INDEX IF NOT EXISTS idx_rules_account ON auto_reply_rules(account_id);

    CREATE TABLE IF NOT EXISTS ai_provider_configs (
      id TEXT PRIMARY KEY,
      type TEXT NOT NULL,
      provider TEXT NOT NULL,
      model TEXT NOT NULL,
      api_key_encrypted TEXT NOT NULL,
      base_url TEXT,
      system_prompt TEXT,
      is_default INTEGER NOT NULL DEFAULT 0,
      created_at INTEGER NOT NULL,
      updated_at INTEGER NOT NULL
    );

    CREATE UNIQUE INDEX IF NOT EXISTS idx_ai_config_type ON ai_provider_configs(type);

    CREATE TABLE IF NOT EXISTS chat_histories (
      id TEXT PRIMARY KEY,
      type TEXT NOT NULL DEFAULT 'chat',
      role TEXT NOT NULL,
      content TEXT NOT NULL,
      provider TEXT,
      model TEXT,
      token_used INTEGER,
      created_at INTEGER NOT NULL
    );

    CREATE INDEX IF NOT EXISTS idx_chat_type_time ON chat_histories(type, created_at);

    CREATE TABLE IF NOT EXISTS live_reviews (
      id TEXT PRIMARY KEY,
      history_id TEXT NOT NULL UNIQUE,
      target_id TEXT NOT NULL,
      account_id TEXT,
      summary_json TEXT NOT NULL,
      overview TEXT NOT NULL,
      highlights TEXT NOT NULL,
      highlight_moments TEXT NOT NULL,
      improvements TEXT NOT NULL,
      suggestions TEXT NOT NULL,
      metrics_table TEXT NOT NULL,
      notes TEXT,
      tags TEXT,
      notify_channels TEXT,
      prompt_tokens INTEGER,
      completion_tokens INTEGER,
      total_tokens INTEGER,
      model_used TEXT,
      created_at INTEGER NOT NULL,
      updated_at INTEGER NOT NULL
    );

    CREATE INDEX IF NOT EXISTS idx_reviews_history ON live_reviews(history_id);
    CREATE INDEX IF NOT EXISTS idx_reviews_target ON live_reviews(target_id);
    CREATE INDEX IF NOT EXISTS idx_reviews_created ON live_reviews(created_at);

    CREATE TABLE IF NOT EXISTS notify_channels (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      channel_type TEXT NOT NULL,
      config_json TEXT NOT NULL,
      is_enabled INTEGER NOT NULL DEFAULT 1,
      notify_on TEXT NOT NULL DEFAULT 'live_end',
      created_at INTEGER NOT NULL,
      updated_at INTEGER NOT NULL
    );

    CREATE TABLE IF NOT EXISTS chat_sessions (
      id TEXT PRIMARY KEY,
      type TEXT NOT NULL DEFAULT 'chat',
      title TEXT NOT NULL,
      created_at INTEGER NOT NULL,
      updated_at INTEGER NOT NULL
    );

    CREATE INDEX IF NOT EXISTS idx_sessions_type_time ON chat_sessions(type, updated_at);

    CREATE TABLE IF NOT EXISTS content_monitor_targets (
      id TEXT PRIMARY KEY,
      platform TEXT NOT NULL,
      author_id TEXT NOT NULL,
      author_name TEXT NOT NULL,
      avatar_url TEXT,
      home_url TEXT,
      check_interval_seconds INTEGER NOT NULL DEFAULT 300,
      is_enabled INTEGER NOT NULL DEFAULT 1,
      last_check_at INTEGER,
      created_at INTEGER NOT NULL,
      updated_at INTEGER NOT NULL
    );

    CREATE UNIQUE INDEX IF NOT EXISTS idx_cmt_platform_author ON content_monitor_targets(platform, author_id);

    CREATE TABLE IF NOT EXISTS content_monitor_records (
      id TEXT PRIMARY KEY,
      target_id TEXT NOT NULL,
      platform TEXT NOT NULL,
      author_id TEXT NOT NULL,
      author_name TEXT NOT NULL,
      content_id TEXT NOT NULL,
      content_type TEXT,
      title TEXT,
      description TEXT,
      content_url TEXT,
      pic_url TEXT,
      download_url TEXT,
      is_downloaded INTEGER NOT NULL DEFAULT 0,
      published_at INTEGER,
      is_notified INTEGER NOT NULL DEFAULT 0,
      created_at INTEGER NOT NULL
    );

    CREATE INDEX IF NOT EXISTS idx_cmr_target_time ON content_monitor_records(target_id, created_at);
    CREATE INDEX IF NOT EXISTS idx_cmr_content_uniq ON content_monitor_records(target_id, content_id);
  `)

  logger.info('数据库表创建完成')
}

function migrateDatabase(sqlite: Database.Database) {
  logger.info('开始数据库迁移...')

  // 确保 chat_sessions 表存在（旧数据库可能没有）
  sqlite.exec(`
    CREATE TABLE IF NOT EXISTS chat_sessions (
      id TEXT PRIMARY KEY,
      type TEXT NOT NULL DEFAULT 'chat',
      title TEXT NOT NULL,
      created_at INTEGER NOT NULL,
      updated_at INTEGER NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_sessions_type_time ON chat_sessions(type, updated_at);
  `)

  const hasSessionIdColumn = sqlite.prepare(
    `SELECT COUNT(*) as count FROM pragma_table_info('chat_histories') WHERE name = 'session_id'`
  ).get() as { count: number }

  if (!hasSessionIdColumn.count) {
    logger.info('chat_histories 表缺少 session_id 列，添加中...')
    sqlite.exec(`ALTER TABLE chat_histories ADD COLUMN session_id TEXT NOT NULL DEFAULT ''`)

    const defaultSessionId = crypto.randomUUID()
    sqlite.exec(`
      INSERT OR IGNORE INTO chat_sessions (id, type, title, created_at, updated_at)
      VALUES ('${defaultSessionId}', 'chat', '历史对话', ${Date.now()}, ${Date.now()});
    `)
    sqlite.exec(`UPDATE chat_histories SET session_id = '${defaultSessionId}' WHERE session_id = ''`)

    logger.info('chat_histories 表迁移完成')
  }

  sqlite.exec(`
    CREATE TABLE IF NOT EXISTS content_monitor_targets (
      id TEXT PRIMARY KEY,
      platform TEXT NOT NULL,
      author_id TEXT NOT NULL,
      author_name TEXT NOT NULL,
      avatar_url TEXT,
      home_url TEXT,
      check_interval_seconds INTEGER NOT NULL DEFAULT 300,
      is_enabled INTEGER NOT NULL DEFAULT 1,
      last_check_at INTEGER,
      created_at INTEGER NOT NULL,
      updated_at INTEGER NOT NULL
    );
    CREATE UNIQUE INDEX IF NOT EXISTS idx_cmt_platform_author ON content_monitor_targets(platform, author_id);
    CREATE TABLE IF NOT EXISTS content_monitor_records (
      id TEXT PRIMARY KEY,
      target_id TEXT NOT NULL,
      platform TEXT NOT NULL,
      author_id TEXT NOT NULL,
      author_name TEXT NOT NULL,
      content_id TEXT NOT NULL,
      content_type TEXT,
      title TEXT,
      description TEXT,
      content_url TEXT,
      pic_url TEXT,
      download_url TEXT,
      is_downloaded INTEGER NOT NULL DEFAULT 0,
      published_at INTEGER,
      is_notified INTEGER NOT NULL DEFAULT 0,
      created_at INTEGER NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_cmr_target_time ON content_monitor_records(target_id, created_at);
    CREATE INDEX IF NOT EXISTS idx_cmr_content_uniq ON content_monitor_records(target_id, content_id);
  `)

  // 兼容已有数据库：新增 download_url 和 is_downloaded 列
  try { sqlite.exec(`ALTER TABLE content_monitor_records ADD COLUMN download_url TEXT`) } catch {}
  try { sqlite.exec(`ALTER TABLE content_monitor_records ADD COLUMN is_downloaded INTEGER NOT NULL DEFAULT 0`) } catch {}
  // 重置旧数据标记（之前 bug 导致新记录被错误标记为已下载）
  sqlite.exec(`UPDATE content_monitor_records SET is_downloaded = 0 WHERE is_downloaded = 1`)

  // 兼容已有数据库：新增 is_notify 和 notify_schedule_time 列
  try { sqlite.exec(`ALTER TABLE content_monitor_targets ADD COLUMN is_notify INTEGER NOT NULL DEFAULT 1`) } catch {}
  try { sqlite.exec(`ALTER TABLE content_monitor_targets ADD COLUMN notify_schedule_time TEXT`) } catch {}

  // 兼容已有数据库：新增 video_tasks 表
  sqlite.exec(`
    CREATE TABLE IF NOT EXISTS video_tasks (
      id TEXT PRIMARY KEY,
      recording_id TEXT NOT NULL,
      file_id TEXT,
      history_id TEXT,
      target_id TEXT,
      mode TEXT NOT NULL DEFAULT 'data_only',
      status TEXT NOT NULL DEFAULT 'pending',
      progress INTEGER NOT NULL DEFAULT 0,
      error_message TEXT,
      review_id TEXT,
      started_at INTEGER,
      completed_at INTEGER,
      created_at INTEGER NOT NULL,
      updated_at INTEGER NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_vt_recording ON video_tasks(recording_id);
    CREATE INDEX IF NOT EXISTS idx_vt_history ON video_tasks(history_id);
    CREATE INDEX IF NOT EXISTS idx_vt_status ON video_tasks(status);
  `)

  // 兼容已有数据库：新增 monitor_targets 推送配置列
  try { sqlite.exec(`ALTER TABLE monitor_targets ADD COLUMN notify_live_start INTEGER NOT NULL DEFAULT 0`) } catch {}
  try { sqlite.exec(`ALTER TABLE monitor_targets ADD COLUMN notify_live_end INTEGER NOT NULL DEFAULT 0`) } catch {}
  try { sqlite.exec(`ALTER TABLE monitor_targets ADD COLUMN notify_review INTEGER NOT NULL DEFAULT 0`) } catch {}

  // 兼容已有数据库：live_room_snapshots 新增罗盘经营数据列
  const compassColumns = [
    'total_pv INTEGER',
    'feed_ratio REAL',
    'feed_pv INTEGER',
    'square_ratio REAL',
    'square_pv INTEGER',
    'search_ratio REAL',
    'search_pv INTEGER',
    'video_ratio REAL',
    'video_pv INTEGER',
    'other_ratio REAL',
    'other_pv INTEGER',
    'uv_value REAL',
    'pay_amt REAL',
    'pay_cnt INTEGER',
    'gpm REAL',
    'avg_order_price REAL',
    'order_conversion_rate REAL',
    'paid_pv INTEGER',
    'paid_ratio REAL',
    'paid_cost REAL',
    'paid_direct_gmv REAL',
    'paid_direct_roi REAL',
    'paid_overall_roi REAL',
  ]
  for (const col of compassColumns) {
    const colName = col.split(' ')[0]
    try { sqlite.exec(`ALTER TABLE live_room_snapshots ADD COLUMN ${col}`) } catch {}
  }
  logger.info('live_room_snapshots 罗盘数据列迁移完成')

  // accounts 表新增 tags 和 content_style 字段
  try { sqlite.exec('ALTER TABLE accounts ADD COLUMN tags TEXT') } catch {}
  try { sqlite.exec('ALTER TABLE accounts ADD COLUMN content_style TEXT') } catch {}
  logger.info('accounts 标签字段迁移完成')

  // 新增 video_clips 表
  sqlite.exec(`
    CREATE TABLE IF NOT EXISTS video_clips (
      id TEXT PRIMARY KEY,
      recording_file_id TEXT NOT NULL,
      history_id TEXT,
      start_ms INTEGER NOT NULL,
      end_ms INTEGER NOT NULL,
      duration_ms INTEGER NOT NULL,
      video_path TEXT NOT NULL,
      cover_path TEXT,
      heat_score INTEGER NOT NULL DEFAULT 0,
      highlight_type TEXT,
      ai_title TEXT,
      ai_description TEXT,
      ai_tags TEXT,
      status TEXT NOT NULL DEFAULT 'generated',
      created_at INTEGER NOT NULL,
      updated_at INTEGER NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_vc_recording_file ON video_clips(recording_file_id);
    CREATE INDEX IF NOT EXISTS idx_vc_history ON video_clips(history_id);
    CREATE INDEX IF NOT EXISTS idx_vc_status ON video_clips(status);
  `)

  // 迁移：recording_files 表新增 transcription 列
  try { sqlite.exec('ALTER TABLE recording_files ADD COLUMN transcription TEXT') } catch {}
  logger.info('recording_files transcription 列迁移完成')

  // 迁移：recording_files 表新增 host_name / platform / start_time / end_time 列
  try { sqlite.exec('ALTER TABLE recording_files ADD COLUMN host_name TEXT NOT NULL DEFAULT \'\'') } catch {}
  try { sqlite.exec('ALTER TABLE recording_files ADD COLUMN platform TEXT NOT NULL DEFAULT \'douyin\'') } catch {}
  try { sqlite.exec('ALTER TABLE recording_files ADD COLUMN start_time INTEGER NOT NULL DEFAULT 0') } catch {}
  try { sqlite.exec('ALTER TABLE recording_files ADD COLUMN end_time INTEGER NOT NULL DEFAULT 0') } catch {}
  logger.info('recording_files host_name/platform/start_time/end_time 列迁移完成')

  // 回填已有录制文件数据：recording_files.id = ${targetId}_${timestamp}
  // 从 recordings 表关联补全 host_name / platform / start_time
  try {
    const legacyRows = sqlite.prepare(`
      SELECT rf.id, substr(rf.id, 0, instr(rf.id, '_')) AS target_id
      FROM recording_files rf
      WHERE rf.host_name = '' OR rf.start_time = 0
    `).all() as { id: string; target_id: string }[]
    if (legacyRows.length > 0) {
      logger.info(`回填 ${legacyRows.length} 个录制文件的元数据...`)
      const updateStmt = sqlite.prepare(`
        UPDATE recording_files SET host_name = ?, platform = ?, start_time = ? WHERE id = ?
      `)
      for (const row of legacyRows) {
        const targetId = row.target_id
        if (!targetId) continue
        const recRows = sqlite.prepare(
          'SELECT host_name, platform, started_at FROM recordings WHERE target_id = ? LIMIT 1'
        ).all(targetId) as { host_name: string; platform: string; started_at: number }[]
        if (recRows.length > 0) {
          const r = recRows[0]
          updateStmt.run(r.host_name || '', r.platform || 'douyin', r.started_at || 0, row.id)
        }
      }
      logger.info('recording_files 已有数据回填完成')
    }
  } catch (err) {
    logger.warn('回填录制文件元数据出错', err)
  }

  logger.info('数据库迁移完成')
}

export function getDb() {
  if (!_db) {
    throw new Error('数据库未初始化，请先调用 initDatabase()')
  }
  return _db
}

export function closeDatabase() {
  if (_db) {
    const sqlite = (_db as any).$client as Database.Database
    sqlite.close()
    _db = null
    logger.info('数据库连接已关闭')
  }
}
