import { BaseChannel } from './BaseChannel'
import type { NotifyPayload } from './BaseChannel'

export class DemoChannel extends BaseChannel {
  readonly channelType = 'demo'

  constructor(
    protected channelId: string,
    protected channelName: string,
    protected config: Record<string, string>,
  ) {
    super(channelId, channelName, config)
  }

  async send(payload: NotifyPayload): Promise<{ success: boolean; channelId: string; channelName: string; error?: string }> {
    try {
      return this.success()
    } catch (error) {
      return this.fail(error instanceof Error ? error.message : '未知错误')
    }
  }
}
