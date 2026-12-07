import { IPC_CHANNELS } from 'shared/ipcChannels'
import { typedIpcMainHandle } from '#/utils'
import { ReviewGenerator } from '#/review/ReviewGenerator'
import { liveReviewDao, monitorHistoryDao, monitorTargetDao } from '#/database'
import { buildNotifyPayload, notifyAll } from '#/notifier/NotifierManager'
import type { ReviewAIConfig, ReviewGenerateResult } from '#/review'

export function registerReviewIPC() {
  typedIpcMainHandle(
    IPC_CHANNELS.tasks.review.generate,
    async (_, { historyId, aiConfig }: { historyId: string; aiConfig: ReviewAIConfig }) => {
      try {
        const generator = new ReviewGenerator(aiConfig)
        const result = await generator.generate(historyId)
        if (result.success && result.review) {
          const history = monitorHistoryDao.getHistoryById(historyId)
          const target = history ? monitorTargetDao.getTargetById(history.targetId) : null
          if (target?.notifyOnReview) {
            const highlights: string[] = []
            try {
              const moments = JSON.parse(result.review.highlightMoments || '[]')
              for (const h of moments.slice(0, 3)) {
                highlights.push(h.description || h.title || '')
              }
            } catch {}
            notifyAll(buildNotifyPayload(
              history?.hostName || '',
              new Date().toLocaleDateString('zh-CN'),
              history?.duration ? `${Math.floor(history.duration / 60)} 分钟` : '',
              history?.platform || '',
              result.review.overview || '直播回顾已生成',
              '', '', '', '',
              highlights,
              result.review.suggestions || '',
              'live_review',
            ))
          }
        }
        return result
      } catch (error) {
        const errorMessage = error instanceof Error ? error.message : String(error)
        return { success: false, error: errorMessage } as ReviewGenerateResult
      }
    },
  )

  typedIpcMainHandle(
    IPC_CHANNELS.tasks.review.getReview,
    async (_, { historyId }: { historyId: string }) => {
      return liveReviewDao.getReviewByHistoryId(historyId)
    },
  )

  typedIpcMainHandle(
    IPC_CHANNELS.tasks.review.getReviewById,
    async (_event, reviewId: string) => {
      return liveReviewDao.getReviewById(reviewId)
    },
  )

  typedIpcMainHandle(
    IPC_CHANNELS.tasks.review.getReviewsByTarget,
    async (_, { targetId }: { targetId: string }) => {
      return liveReviewDao.getReviewsByTargetId(targetId)
    },
  )
}
