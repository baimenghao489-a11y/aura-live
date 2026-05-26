export interface ILiveDetector {
  readonly platform: MonitorPlatform
  detect(url: string): Promise<LiveStatusInfo>
}
