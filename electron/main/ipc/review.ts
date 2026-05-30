import { IPC_CHANNELS } from 'shared/ipcChannels'
import { typedIpcMainHandle } from '#/utils'
import { ReviewGenerator } from '#/review/ReviewGenerator'
import { liveReviewDao } from '#/database'
import type { ReviewAIConfig, ReviewGenerateResult } from '#/review'

export function registerReviewIPC() {
  typedIpcMainHandle(
    IPC_CHANNELS.tasks.review.generate,
    async (_, { historyId, aiConfig }: { historyId: string; aiConfig: ReviewAIConfig }) => {
      try {
        const generator = new ReviewGenerator(aiConfig)
        const result = await generator.generate(historyId)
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
