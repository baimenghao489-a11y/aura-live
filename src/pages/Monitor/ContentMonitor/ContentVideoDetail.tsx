import { ArrowLeftIcon, Loader2Icon, SparklesIcon, AudioLinesIcon, CheckCircle2Icon, XCircleIcon, BotIcon, PlayIcon, DownloadIcon, ArrowDownIcon, MicIcon } from 'lucide-react'
import React, { useEffect, useState, useRef } from 'react'
import { useParams, useNavigate } from 'react-router'
import { IPC_CHANNELS } from 'shared/ipcChannels'
import VideoPlayer from '@/components/common/VideoPlayer'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Progress } from '@/components/ui/progress'
import { ScrollArea } from '@/components/ui/scroll-area'
import { Separator } from '@/components/ui/separator'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { useToast } from '@/hooks/useToast'

interface TranscriptSeg {
  startMs: number
  endMs: number
  text: string
}

interface FullAnalysisResult {
  segments: Array<{ startTime: number; endTime: number; frames: any[]; transcript: string }>
  transcript: { segments: TranscriptSeg[]; fullText: string }
  viralAnalysis?: { hookScore: number; hookAnalysis: string; pacingAnalysis: string; emotionalArc: string; keyViralFactors: string[]; targetAudience: string; contentFormula: string }
  duration: number
}

function fmt(ms: number): string {
  if (!isFinite(ms) || ms < 0) return '00:00'
  const s = Math.floor(ms / 1000)
  const m = Math.floor(s / 60)
  const sec = s % 60
  return `${String(m).padStart(2, '0')}:${String(sec).padStart(2, '0')}`
}

export default function ContentVideoDetail() {
  const { id: targetId, recordId } = useParams<{ id: string; recordId: string }>()
  const navigate = useNavigate()
  const { toast } = useToast()

  const [loading, setLoading] = useState(true)
  const [record, setRecord] = useState<any>(null)

  // Video
  const [videoUrl, setVideoUrl] = useState<string | null>(null)
  const [videoFormat, setVideoFormat] = useState<string | undefined>(undefined)
  const [downloading, setDownloading] = useState(false)
  const [downloadPct, setDownloadPct] = useState(0)
  const downloadPctRef = useRef(0)

  // Transcription
  const [transcribing, setTranscribing] = useState(false)
  const [transcriptSegs, setTranscriptSegs] = useState<TranscriptSeg[]>([])
  const [transcriptFullText, setTranscriptFullText] = useState('')
  const [seekTime, setSeekTime] = useState<number | null>(null)
  const seekRef = useRef(0)

  // AI Analysis
  const [analyzing, setAnalyzing] = useState(false)
  const [analysisData, setAnalysisData] = useState<FullAnalysisResult | null>(null)
  const [analysisProgress, setAnalysisProgress] = useState(0)
  const [analysisStageLabel, setAnalysisStageLabel] = useState('')
  const analyzingContentIdRef = useRef<string | null>(null)

  // Listen for analysis task progress (taskStatus events match by recordingId)
  useEffect(() => {
    const unsub = window.ipcRenderer.on(IPC_CHANNELS.tasks.videoTask.taskStatus, (task: any) => {
      if (!analyzingContentIdRef.current || task.recordingId !== analyzingContentIdRef.current) return
      if (task.progress !== undefined) {
        setAnalysisProgress(task.progress)
      }
      if (task.stage) {
        const stageLabels: Record<string, string> = {
          extracting: '提取关键帧',
          analyzing_frames: 'AI 画面分析',
          generating_review: '生成分析报告',
        }
        setAnalysisStageLabel(stageLabels[task.stage] || task.stage)
      }
      if (task.status === 'failed') {
        setAnalyzing(false)
        setAnalysisProgress(0)
        setAnalysisStageLabel('')
        analyzingContentIdRef.current = null
      }
    })
    return () => { unsub?.() }
  }, [])

  // Load record on mount — immediately checks for existing video + data
  useEffect(() => {
    if (!targetId || !recordId) return
    loadRecord()
  }, [targetId, recordId])

  // Listen for download progress (throttled to avoid flicker)
  useEffect(() => {
    const unsub = window.ipcRenderer.on(IPC_CHANNELS.tasks.contentMonitor.downloadProgress, (progress: any) => {
      if (progress.recordId === record?.contentId) {
        const pct = progress.percent || 0
        // Only update React state when pct changes by >= 2% to avoid flicker
        if (Math.abs(pct - downloadPctRef.current) >= 2 || pct === 0 || pct >= 100) {
          downloadPctRef.current = pct
          setDownloadPct(pct)
        }
      }
    })
    return () => { unsub?.() }
  }, [record])

  async function loadRecord() {
    setLoading(true)
    try {
      const records: any[] = await window.ipcRenderer.invoke(IPC_CHANNELS.tasks.contentMonitor.getRecords, {
        targetId: targetId!, limit: 1000, offset: 0,
      })
      const found = records.find(r => r.id === recordId)
      if (!found) {
        toast.error('记录不存在')
        setLoading(false)
        return
      }
      setRecord(found)

      // Try to download video (reuses existing files)
      if (found.contentId) {
        downloadVideo(found, /* silent */ true)
      }

      // Check for existing analysis/transcript from database
      if (found.contentId) {
        try {
          const review = await window.ipcRenderer.invoke(IPC_CHANNELS.tasks.review.getReviewById, found.contentId)
          if (review?.notes) {
            const parsed = typeof review.notes === 'string' ? JSON.parse(review.notes) : review.notes
            // New format: { status: 'transcribed'|'analyzed', data: FullAnalysisResult }
            const data = parsed.status ? parsed.data : parsed
            if (data?.transcript?.segments) {
              setTranscriptSegs(data.transcript.segments)
              setTranscriptFullText(data.transcript.fullText || '')
            }
            if (parsed.status === 'analyzed' || data?.viralAnalysis) {
              setAnalysisData(data as FullAnalysisResult)
            }
          }
        } catch {}
      }
    } catch (err) {
      console.error('Failed to load detail:', err)
      toast.error('加载详情失败')
    }
    setLoading(false)
  }

  async function loadAnalysisFromReview(reviewId: string) {
    try {
      const review = await window.ipcRenderer.invoke(IPC_CHANNELS.tasks.review.getReviewById, reviewId)
      if (review?.notes) {
        const parsed = typeof review.notes === 'string' ? JSON.parse(review.notes) : review.notes
        const data = parsed.status ? parsed.data : parsed
        setAnalysisData(data as FullAnalysisResult)
      }
    } catch {}
  }

  /** Download video and set playback URL. silent=true skips loading indicator */
  async function downloadVideo(record: any, silent?: boolean): Promise<string | null> {
    if (!record?.contentId) return null
    if (!silent) setDownloading(true)
    setDownloadPct(0)
    downloadPctRef.current = 0
    try {
      const dlResult: any = await window.ipcRenderer.invoke(IPC_CHANNELS.tasks.contentMonitor.downloadRecord, {
        recordId: record.id,
        awemeId: record.contentId,
        authorName: record.authorName,
        title: record.title,
      })
      if (dlResult?.success && dlResult.filePath) {
        const mediaInfo: { url: string; format: string } = await window.ipcRenderer.invoke(IPC_CHANNELS.app.getMediaUrl, dlResult.filePath)
        setVideoUrl(mediaInfo.url)
        setVideoFormat(mediaInfo.format)
        return dlResult.filePath
      }
      if (!silent) toast.error('视频下载失败')
      return null
    } catch {
      if (!silent) toast.error('视频下载异常')
      return null
    } finally {
      if (!silent) setDownloading(false)
    }
  }

  async function handleTranscribe() {
    if (!record?.contentId || !targetId) return

    // Get video file first (reuses existing file)
    let filePath = await downloadVideo(record)
    if (!filePath) return

    // Transcribe using existing file path (skip re-download)
    setTranscribing(true)
    try {
      const result: any = await window.ipcRenderer.invoke(IPC_CHANNELS.tasks.contentMonitor.transcribeVideoContent, {
        awemeId: record.contentId,
        authorName: record.authorName,
        targetId,
        title: record.title,
        filePath,
      })
      if (result?.success && result.segments) {
        setTranscriptSegs(result.segments)
        setTranscriptFullText(result.fullText || '')
        toast.success(`转录完成: ${result.segments.length} 段`)
      } else {
        toast.error(result?.error || '转录失败')
      }
    } catch {
      toast.error('转录异常')
    }
    setTranscribing(false)
  }

  async function handleAnalyze() {
    if (!record?.contentId || !targetId || !transcriptSegs.length) return
    setAnalyzing(true)
    setAnalysisProgress(0)
    setAnalysisStageLabel('准备中...')
    analyzingContentIdRef.current = record.contentId
    try {
      const result: any = await window.ipcRenderer.invoke(IPC_CHANNELS.tasks.contentMonitor.analyzeVideoContent, {
        awemeId: record.contentId,
        targetId,
        title: record.title,
        authorName: record.authorName,
      })
      if (result?.success && result.reviewId) {
        toast.success('AI 分析完成')
        setAnalysisProgress(100)
        setAnalysisStageLabel('分析完成')
        analyzingContentIdRef.current = null
        await loadAnalysisFromReview(result.reviewId)
      } else {
        toast.error(result?.error || 'AI 分析失败')
      }
    } catch {
      toast.error('AI 分析异常')
    }
    setAnalyzing(false)
  }

  const hasTranscript = transcriptSegs.length > 0
  const hasAnalysis = !!analysisData
  const isAnalyzingNow = analyzing

  if (loading) {
    return (
      <div className="h-full flex items-center justify-center">
        <div className="text-center space-y-3">
          <Loader2Icon className="h-6 w-6 animate-spin mx-auto text-muted-foreground" />
          <p className="text-sm text-muted-foreground">加载详情...</p>
        </div>
      </div>
    )
  }

  if (!record) {
    return (
      <div className="h-full flex flex-col items-center justify-center gap-4">
        <p className="text-sm text-muted-foreground">记录不存在</p>
        <Button variant="outline" size="sm" onClick={() => navigate(-1)}>返回</Button>
      </div>
    )
  }

  const viral = analysisData?.viralAnalysis

  return (
    <div className="h-full flex flex-col">
      {/* Header */}
      <div className="flex items-center justify-between px-6 py-3 border-b shrink-0">
        <div className="flex items-center gap-3 min-w-0">
          <Button variant="ghost" size="sm" onClick={() => navigate(-1)}>
            <ArrowLeftIcon className="mr-1.5 h-4 w-4" />
            返回
          </Button>
          <Separator orientation="vertical" className="h-5" />
          <div className="min-w-0 flex-1">
            <h1 className="text-sm font-medium truncate">{record.title || '(无标题)'}</h1>
          </div>
        </div>
        {/* Action buttons */}
        <div className="flex items-center gap-2 shrink-0">
          {/* Step 1: Transcribe */}
          {!hasTranscript && !transcribing && (
            <Button size="sm" className="h-8 text-xs" onClick={handleTranscribe}>
              <AudioLinesIcon className="h-3.5 w-3.5 mr-1.5" />
              开始转录
            </Button>
          )}
          {transcribing && (
            <Button size="sm" className="h-8 text-xs" disabled>
              <Loader2Icon className="h-3.5 w-3.5 animate-spin mr-1.5" />
              转录中...
            </Button>
          )}
          {hasTranscript && !transcribing && (
            <Badge variant="secondary" className="h-7 text-xs gap-1">
              <CheckCircle2Icon className="h-3 w-3 text-green-500" />
              已转录
            </Badge>
          )}

          {/* Step 2: AI Analysis */}
          {hasTranscript && !hasAnalysis && !isAnalyzingNow && (
            <Button size="sm" className="h-8 text-xs" variant="default" onClick={handleAnalyze}>
              <BotIcon className="h-3.5 w-3.5 mr-1.5" />
              AI 分析
            </Button>
          )}
          {isAnalyzingNow && (
            <Button size="sm" className="h-8 text-xs" variant="outline" disabled>
              <Loader2Icon className="h-3.5 w-3.5 animate-spin mr-1.5" />
              分析中...
            </Button>
          )}
          {hasAnalysis && (
            <Badge variant="secondary" className="h-7 text-xs gap-1">
              <CheckCircle2Icon className="h-3 w-3 text-green-500" />
              {viral ? `爆款 ${viral.hookScore}/10` : '已分析'}
            </Badge>
          )}
        </div>
      </div>

      {/* Main layout: left video + right analysis */}
      <div className="flex-1 flex min-h-0">
        {/* Left: Video */}
        <div className="w-[40%] min-w-[320px] max-w-[480px] border-r bg-black flex flex-col">
          {videoUrl ? (
            <div className="flex-1 relative">
              <VideoPlayer src={videoUrl} format={videoFormat} className="w-full h-full" seekTime={seekTime} />
            </div>
          ) : downloading ? (
            <div className="flex-1 flex items-center justify-center">
              <div className="text-center text-white/60 space-y-3">
                <Loader2Icon className="h-8 w-8 animate-spin mx-auto" />
                <p className="text-sm">正在下载视频...</p>
                {downloadPct > 0 && (
                  <div className="w-48">
                    <Progress value={downloadPct} className="h-1.5" />
                    <p className="text-xs mt-1 text-white/40">{downloadPct}%</p>
                  </div>
                )}
              </div>
            </div>
          ) : (
            <div className="flex-1 flex items-center justify-center">
              <div className="text-center text-white/40 space-y-4">
                <PlayIcon className="h-14 w-14 mx-auto opacity-30" />
                <p className="text-sm">点击"开始转录"</p>
                <p className="text-xs opacity-60">将自动下载视频并转为文字</p>
                <Button
                  variant="secondary"
                  size="sm"
                  className="bg-white/10 hover:bg-white/20 text-white border-0"
                  onClick={handleTranscribe}
                  disabled={transcribing}
                >
                  {transcribing ? (
                    <><Loader2Icon className="h-4 w-4 animate-spin mr-1.5" />下载中...</>
                  ) : (
                    <><ArrowDownIcon className="h-4 w-4 mr-1.5" />下载并开始转录</>
                  )}
                </Button>
              </div>
            </div>
          )}

          {/* Video metadata bar */}
          <div className="shrink-0 px-4 py-2 bg-black/90 border-t border-white/10 flex items-center gap-3 text-xs text-white/60">
            <span className="truncate">{record.title || '(无标题)'}</span>
            {record.contentUrl && (
              <Button variant="ghost" size="sm" className="h-6 text-[10px] text-white/50 ml-auto" onClick={() => window.open(record.contentUrl, '_blank')}>
                查看原文 ↗
              </Button>
            )}
          </div>
        </div>

        {/* Right: Analysis */}
        <div className="flex-1 min-w-0 bg-background flex flex-col">
          {/* Status / Progress bar */}
          <div className="shrink-0 px-4 py-2 border-b flex items-center min-h-[40px]">
            {/* Status indicators */}
            <div className="flex items-center gap-3 text-xs">
              {/* Step 1 indicator */}
              <div className={`flex items-center gap-1.5 ${hasTranscript ? 'text-green-500' : transcribing ? 'text-blue-500' : 'text-muted-foreground'}`}>
                <div className={`w-5 h-5 rounded-full flex items-center justify-center text-[10px] font-bold ${hasTranscript ? 'bg-green-500/20' : transcribing ? 'bg-blue-500/20' : 'bg-muted'}`}>1</div>
                <span>{transcribing ? '转录音频...' : hasTranscript ? '转录完成' : '转录'}</span>
              </div>

              <div className="text-muted-foreground/40">→</div>

              {/* Step 2 indicator */}
              <div className={`flex items-center gap-1.5 ${hasAnalysis ? 'text-green-500' : isAnalyzingNow ? 'text-blue-500' : hasTranscript ? 'text-muted-foreground' : 'text-muted-foreground/40'}`}>
                <div className={`w-5 h-5 rounded-full flex items-center justify-center text-[10px] font-bold ${hasAnalysis ? 'bg-green-500/20' : isAnalyzingNow ? 'bg-blue-500/20' : 'bg-muted'}`}>2</div>
                <span>{isAnalyzingNow ? `AI 分析中 ${analysisProgress}%` : hasAnalysis ? '分析完成' : 'AI 分析'}</span>
              </div>

              {isAnalyzingNow && (
                <Progress value={analysisProgress} className="h-1 w-16 ml-2" />
              )}
            </div>
          </div>

          {/* Content */}
          {hasAnalysis ? (
            <Tabs defaultValue="transcript" className="flex-1 flex flex-col min-h-0">
              <div className="shrink-0 px-4 pt-2">
                <TabsList className="h-8">
                  <TabsTrigger value="transcript" className="text-xs h-7 px-3">话术转录</TabsTrigger>
                  <TabsTrigger value="timeline" className="text-xs h-7 px-3">片段时间轴</TabsTrigger>
                  {viral && <TabsTrigger value="analysis" className="text-xs h-7 px-3">AI 分析</TabsTrigger>}
                </TabsList>
              </div>

              <div className="flex-1 min-h-0 px-4 pb-4">
                {/* Transcript */}
                <TabsContent value="transcript" className="mt-2 h-full data-[state=active]:flex flex-col">
                  <ScrollArea className="flex-1">
                    {transcriptSegs.length > 0 ? (
                      <div className="space-y-0">
                        {transcriptSegs.map((seg, i) => (
                          <div
                            key={i}
                            className="flex gap-2 py-1.5 border-b last:border-b-0 hover:bg-muted/20 rounded cursor-pointer transition-colors hover:text-primary"
                            onClick={() => setSeekTime(seg.startMs)}
                            title="点击跳转到此时间点"
                          >
                            <span className="text-[10px] text-muted-foreground font-mono shrink-0 w-10 pt-0.5">{fmt(seg.startMs)}</span>
                            <p className="text-sm">{seg.text}</p>
                          </div>
                        ))}
                      </div>
                    ) : (
                      <p className="text-sm text-muted-foreground py-8 text-center">暂无话术</p>
                    )}
                  </ScrollArea>
                </TabsContent>

                {/* Timeline */}
                <TabsContent value="timeline" className="mt-2 h-full data-[state=active]:flex flex-col">
                  <ScrollArea className="flex-1">
                    <div className="space-y-2">
                      {analysisData.segments.map((seg, i) => (
                        <div key={i} className="border-l-2 border-l-primary/30 pl-3 py-2 hover:bg-muted/30 rounded-r transition-colors cursor-pointer"
                          onClick={() => setSeekTime(seg.startTime)}
                          title="点击跳转到此时间点">
                          {/* Segment time badge */}
                          <Badge variant="secondary" className="text-[10px] font-mono h-5 mb-1">{fmt(seg.startTime)} – {fmt(seg.endTime)}</Badge>

                          {/* Frame analysis badges */}
                          {seg.frames.map((frame: any, fi: number) => (
                            <div key={fi} className="flex flex-wrap items-center gap-1 mt-1 cursor-pointer hover:bg-muted/20 rounded px-1"
                              onClick={(e) => { e.stopPropagation(); setSeekTime(frame.timestampMs); }}
                              title={`点击跳转到 ${fmt(frame.timestampMs)}`}>
                              <span className="text-[9px] text-muted-foreground font-mono w-10 shrink-0">{fmt(frame.timestampMs)}</span>
                              {frame.sceneType && <Badge className="text-[9px] bg-blue-500/10 text-blue-600 border-0 h-4">{frame.sceneType}</Badge>}
                              {frame.cameraMovement && <Badge className="text-[9px] bg-purple-500/10 text-purple-600 border-0 h-4">{frame.cameraMovement}</Badge>}
                              {frame.composition && <Badge className="text-[9px] bg-green-500/10 text-green-600 border-0 h-4">{frame.composition}</Badge>}
                              {frame.emotion && <Badge className="text-[9px] bg-yellow-500/10 text-yellow-600 border-0 h-4">{frame.emotion}</Badge>}
                              {frame.description && <span className="text-[10px] text-muted-foreground ml-1">{frame.description}</span>}
                            </div>
                          ))}

                          {/* Transcript */}
                          {seg.transcript && (
                            <div className="text-[11px] bg-muted/30 rounded p-1.5 text-muted-foreground/80 mt-1">
                              <MicIcon className="h-2.5 w-2.5 inline mr-1" />
                              {seg.transcript}
                            </div>
                          )}

                          {/* AI Prompts */}
                          {(seg as any).aiPrompts?.visual && (
                            <div className="mt-1.5 text-[10px] space-y-0.5 border-t pt-1">
                              {(seg as any).aiPrompts.visual && (
                                <p><span className="font-medium text-blue-500">画面：</span>{(seg as any).aiPrompts.visual}</p>
                              )}
                              {(seg as any).aiPrompts.copywriting && (
                                <p><span className="font-medium text-green-500">文案：</span>{(seg as any).aiPrompts.copywriting}</p>
                              )}
                              {(seg as any).aiPrompts.recreation && (
                                <p><span className="font-medium text-purple-500">复刻：</span>{(seg as any).aiPrompts.recreation}</p>
                              )}
                            </div>
                          )}
                        </div>
                      ))}
                    </div>
                  </ScrollArea>
                </TabsContent>

                {/* AI Analysis */}
                {viral && (
                  <TabsContent value="analysis" className="mt-2 h-full data-[state=active]:flex flex-col">
                    <ScrollArea className="flex-1">
                      <div className="space-y-4">
                        <div className="flex items-center gap-2">
                          <SparklesIcon className="h-4 w-4 text-yellow-500" />
                          <span className="text-sm font-medium">爆款评分</span>
                          <span className="text-2xl font-bold text-yellow-500">{viral.hookScore}</span>
                          <span className="text-xs text-muted-foreground">/10</span>
                        </div>
                        {viral.keyViralFactors.length > 0 && (
                          <div className="flex flex-wrap gap-1">
                            {viral.keyViralFactors.map((f: string, i: number) => (
                              <Badge key={i} variant="secondary" className="text-[10px]">{f}</Badge>
                            ))}
                          </div>
                        )}
                        <div className="grid grid-cols-1 gap-3">
                          <div className="bg-muted/30 rounded-lg p-3">
                            <div className="text-[10px] font-medium text-muted-foreground mb-1">钩子分析</div>
                            <p className="text-xs">{viral.hookAnalysis}</p>
                          </div>
                          <div className="bg-muted/30 rounded-lg p-3">
                            <div className="text-[10px] font-medium text-muted-foreground mb-1">节奏分析</div>
                            <p className="text-xs">{viral.pacingAnalysis}</p>
                          </div>
                          <div className="bg-muted/30 rounded-lg p-3">
                            <div className="text-[10px] font-medium text-muted-foreground mb-1">情绪曲线</div>
                            <p className="text-xs">{viral.emotionalArc}</p>
                          </div>
                          {viral.targetAudience && (
                            <div className="bg-muted/30 rounded-lg p-3">
                              <div className="text-[10px] font-medium text-muted-foreground mb-1">目标受众</div>
                              <p className="text-xs">{viral.targetAudience}</p>
                            </div>
                          )}
                          {viral.contentFormula && (
                            <div className="bg-muted/30 rounded-lg p-3">
                              <div className="text-[10px] font-medium text-muted-foreground mb-1">内容公式</div>
                              <p className="text-xs">{viral.contentFormula}</p>
                            </div>
                          )}
                          {(viral as any).recreationBlueprint && (
                            <div className="bg-muted/30 rounded-lg p-3">
                              <div className="text-[10px] font-medium text-muted-foreground mb-1">复刻指南</div>
                              <p className="text-xs whitespace-pre-wrap">{(viral as any).recreationBlueprint}</p>
                            </div>
                          )}
                        </div>
                      </div>
                    </ScrollArea>
                  </TabsContent>
                )}
              </div>
            </Tabs>
          ) : hasTranscript ? (
            // Only transcript available, show transcript tab
            <div className="flex-1 flex flex-col min-h-0">
              <Tabs defaultValue="transcript" className="flex-1 flex flex-col min-h-0">
                <div className="shrink-0 px-4 pt-2">
                  <TabsList className="h-8">
                    <TabsTrigger value="transcript" className="text-xs h-7 px-3">话术转录</TabsTrigger>
                  </TabsList>
                </div>
                <div className="flex-1 min-h-0 px-4 pb-4">
                  <TabsContent value="transcript" className="mt-2 h-full data-[state=active]:flex flex-col">
                    <ScrollArea className="flex-1">
                      <div className="space-y-0">
                        {transcriptSegs.map((seg, i) => (
                          <div
                            key={i}
                            className="flex gap-2 py-1.5 border-b last:border-b-0 hover:bg-muted/20 rounded cursor-pointer transition-colors hover:text-primary"
                            onClick={() => setSeekTime(seg.startMs)}
                            title="点击跳转到此时间点"
                          >
                            <span className="text-[10px] text-muted-foreground font-mono shrink-0 w-10 pt-0.5">{fmt(seg.startMs)}</span>
                            <p className="text-sm">{seg.text}</p>
                          </div>
                        ))}
                      </div>
                    </ScrollArea>
                  </TabsContent>
                </div>
              </Tabs>

              {/* CTA for AI analysis */}
              <div className="shrink-0 px-4 py-3 border-t bg-muted/20">
                <div className="flex items-center justify-between">
                  {isAnalyzingNow ? (
                    <>
                      <div className="flex items-center gap-2 text-xs text-blue-500">
                        <Loader2Icon className="h-3.5 w-3.5 animate-spin" />
                        {analysisStageLabel || 'AI 分析中...'} {analysisProgress}%
                      </div>
                      <Progress value={analysisProgress} className="h-1.5 w-24" />
                    </>
                  ) : (
                    <>
                      <span className="text-xs text-muted-foreground">转录完成，进行深度 AI 分析</span>
                      <Button size="sm" className="h-8 text-xs" onClick={handleAnalyze} disabled={analyzing}>
                        {analyzing ? <Loader2Icon className="h-3.5 w-3.5 animate-spin mr-1" /> : <BotIcon className="h-3.5 w-3.5 mr-1" />}
                        AI 分析
                      </Button>
                    </>
                  )}
                </div>
              </div>
            </div>
          ) : (
            <div className="flex-1 flex items-center justify-center text-sm text-muted-foreground">
              <div className="text-center space-y-2">
                <SparklesIcon className="h-8 w-8 mx-auto opacity-30" />
                <p>点击"开始转录"分析视频内容</p>
                <p className="text-xs opacity-60">先转成文字，再进行 AI 深度分析</p>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  )
}
