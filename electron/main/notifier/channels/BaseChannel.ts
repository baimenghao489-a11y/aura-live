export interface NotifyPayload {
  type?: 'live_review' | 'content_monitor' | 'live_start' | 'live_end'
  hostName: string
  date: string
  duration: string
  overview: string
  gmv: string
  uvValue: string
  orders: string
  viewers: string
  highlights: string[]
  suggestion: string
  detailUrl?: string
  platform: string
}

export interface NotifyResult {
  success: boolean
  channelId: string
  channelName: string
  error?: string
}

export abstract class BaseChannel {
  abstract readonly channelType: string

  constructor(
    protected channelId: string,
    protected channelName: string,
    protected config: Record<string, string>,
  ) {}

  abstract send(payload: NotifyPayload): Promise<NotifyResult>

  protected success(): NotifyResult {
    return { success: true, channelId: this.channelId, channelName: this.channelName }
  }

  protected fail(error: string): NotifyResult {
    return { success: false, channelId: this.channelId, channelName: this.channelName, error }
  }
}
