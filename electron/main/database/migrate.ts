import * as fs from 'node:fs'
import * as path from 'node:path'
import { createLogger } from '#/logger'
import { insertTarget } from './dao/monitorTargetDao'
import { insertHistory, updateHistoryLiveStats } from './dao/monitorHistoryDao'
import { getDb } from './init'

const logger = createLogger('Migration')

export function migrateFromJSON(userDataPath: string): void {
  const cwd = process.cwd()

  migrateTargets(cwd)
  migrateHistory(cwd)
}

function migrateTargets(cwd: string): void {
  const targetsPath = path.join(cwd, 'monitor-targets.json')
  if (!fs.existsSync(targetsPath)) {
    logger.info('monitor-targets.json 不存在，跳过迁移')
    return
  }

  try {
    const raw = JSON.parse(fs.readFileSync(targetsPath, 'utf-8'))
    if (!Array.isArray(raw)) {
      logger.warn('monitor-targets.json 格式不正确')
      return
    }

    const db = getDb()
    const existing = db.get(`SELECT COUNT(*) as count FROM monitor_targets`) as { count: number }

    if (existing.count > 0) {
      logger.info('monitor_targets 表已有数据，跳过迁移')
      return
    }

    for (const target of raw) {
      if (!target.id || !target.platform) continue
      insertTarget({
        id: target.id,
        platform: target.platform,
        url: target.url || '',
        hostName: target.hostName || target.alias || '未知',
        alias: target.alias,
        interval: target.interval,
        enableRecording: target.enableRecording,
        tags: target.tags,
        createdAt: target.createdAt || Date.now(),
      })
    }

    logger.info(`从 monitor-targets.json 迁移了 ${raw.length} 条监控目标`)
  } catch (err) {
    logger.warn('迁移监控目标失败', err)
  }
}

function migrateHistory(cwd: string): void {
  const historyPath = path.join(cwd, 'monitor-history.json')
  if (!fs.existsSync(historyPath)) {
    logger.info('monitor-history.json 不存在，跳过迁移')
    return
  }

  try {
    const raw = JSON.parse(fs.readFileSync(historyPath, 'utf-8'))
    if (!Array.isArray(raw)) {
      logger.warn('monitor-history.json 格式不正确')
      return
    }

    const db = getDb()
    const existing = db.get(`SELECT COUNT(*) as count FROM monitor_history`) as { count: number }

    if (existing.count > 0) {
      logger.info('monitor_history 表已有数据，跳过迁移')
      return
    }

    for (const record of raw) {
      if (!record.id || !record.targetId) continue

      const mr: MonitorHistoryRecord = {
        id: record.id,
        targetId: record.targetId,
        platform: record.platform || 'douyin',
        hostName: record.hostName || '未知',
        startTime: record.startTime || Date.now(),
        endTime: record.endTime,
        duration: record.duration,
        recordingFile: record.recordingFile,
        tradeStats: record.tradeStats,
        trafficStats: record.trafficStats,
        conversionStats: record.conversionStats,
        paidTrafficStats: record.paidTrafficStats,
      }

      insertHistory(mr)
    }

    logger.info(`从 monitor-history.json 迁移了 ${raw.length} 条监控历史`)
  } catch (err) {
    logger.warn('迁移监控历史失败', err)
  }
}
