import flvjs from 'flv.js'
import { PlayIcon, PauseIcon, Volume2Icon, VolumeXIcon, MaximizeIcon, MinimizeIcon } from 'lucide-react'
import { useEffect, useRef, useState, useCallback } from 'react'
import { Slider } from '@/components/ui/slider'

interface VideoPlayerProps {
  src: string
  /** 文件格式: flv / mp4 / ts / webm 等 */
  format?: string
  poster?: string
  className?: string
  /** 设置 seek 时间（毫秒），变化时自动跳转 */
  seekTime?: number | null
  onTimeUpdate?: (currentTime: number) => void
  onDurationChange?: (duration: number) => void
}

/**
 * 检测是否应使用 flv.js 播放
 * - 明确标记为 flv 格式
 * - 注意：很多 .mp4 文件实际内容是 FLV（录制时直接下载 FLV 流但扩展名写了 .mp4），
 *   这种情况原生播放会报错码 4，需要降级到 flv.js
 */
function shouldUseFlv(format?: string): boolean {
  if (!format) return false
  return format.toLowerCase() === 'flv'
}

export default function VideoPlayer({ src, format, poster, className = '', seekTime, onTimeUpdate, onDurationChange }: VideoPlayerProps) {
  const videoRef = useRef<HTMLVideoElement>(null)
  const containerRef = useRef<HTMLDivElement>(null)
  const flvPlayerRef = useRef<flvjs.Player | null>(null)
  const [playing, setPlaying] = useState(false)
  const [muted, setMuted] = useState(false)
  const [currentTime, setCurrentTime] = useState(0)
  const [duration, setDuration] = useState(0)
  const [volume, setVolume] = useState(1)
  const [fullscreen, setFullscreen] = useState(false)
  const [showControls, setShowControls] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [flvMode, setFlvMode] = useState(shouldUseFlv(format))
  const hideTimerRef = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)

  // 初始化 flv.js 播放器
  const initFlvPlayer = useCallback(() => {
    if (!src || !videoRef.current) return

    // 清理旧的 flv 播放器
    if (flvPlayerRef.current) {
      try {
        flvPlayerRef.current.pause()
        flvPlayerRef.current.unload()
        flvPlayerRef.current.detachMediaElement()
        flvPlayerRef.current.destroy()
      } catch {}
      flvPlayerRef.current = null
    }

    if (!flvjs.isSupported()) {
      setError('当前浏览器不支持 FLV 播放')
      return
    }

    // 清除原生 src（避免与 flv.js 冲突）
    videoRef.current.removeAttribute('src')
    videoRef.current.load()

    const player = flvjs.createPlayer(
      {
        type: 'flv',
        url: src,
        isLive: false,
        hasAudio: true,
        hasVideo: true,
      },
      {
        enableStashBuffer: true,
        stashInitialSize: 1024 * 384,
        autoCleanupSourceBuffer: true,
        autoCleanupMaxBackwardDuration: 180,
        autoCleanupMinBackwardDuration: 60,
        lazyLoad: true,
        lazyLoadMaxDuration: 300,
        seekType: 'range',
      },
    )

    player.attachMediaElement(videoRef.current)
    player.load()

    player.on(flvjs.Events.ERROR, (_errorType: string, _errorDetail: string, errorInfo: any) => {
      console.error('[VideoPlayer] flv.js error:', errorInfo)
      setError('视频加载失败，格式可能不兼容')
    })

    flvPlayerRef.current = player
    setError(null)
    setFlvMode(true)
  }, [src])

  // 清理 flv 播放器
  const destroyFlvPlayer = useCallback(() => {
    if (flvPlayerRef.current) {
      try {
        flvPlayerRef.current.pause()
        flvPlayerRef.current.unload()
        flvPlayerRef.current.detachMediaElement()
        flvPlayerRef.current.destroy()
      } catch {}
      flvPlayerRef.current = null
    }
  }, [])

  // flvMode 变化时初始化/清理播放器
  useEffect(() => {
    if (!src) return

    if (flvMode) {
      initFlvPlayer()
    } else {
      destroyFlvPlayer()
      setError(null)
    }

    return () => {
      destroyFlvPlayer()
    }
  }, [src, flvMode, initFlvPlayer, destroyFlvPlayer])

  // src 变化时重置状态
  useEffect(() => {
    setCurrentTime(0)
    setDuration(0)
    setPlaying(false)
    setError(null)
    // 重新判断格式
    setFlvMode(shouldUseFlv(format))
  }, [src, format])

  const togglePlay = useCallback(() => {
    const video = videoRef.current
    if (!video) return
    if (video.paused) {
      video.play().catch((err) => {
        console.warn('[VideoPlayer] play failed:', err)
      })
    } else {
      video.pause()
    }
  }, [])

  const toggleMute = useCallback(() => {
    const video = videoRef.current
    if (!video) return
    video.muted = !video.muted
    setMuted(video.muted)
  }, [])

  const handleVolumeChange = useCallback(([v]: number[]) => {
    const video = videoRef.current
    if (!video) return
    video.volume = v
    setVolume(v)
    if (v === 0) {
      video.muted = true
      setMuted(true)
    } else if (muted) {
      video.muted = false
      setMuted(false)
    }
  }, [muted])

  const handleSeek = useCallback(([v]: number[]) => {
    const video = videoRef.current
    if (!video) return
    video.currentTime = v
    setCurrentTime(v)
  }, [])

  const toggleFullscreen = useCallback(async () => {
    if (!containerRef.current) return
    if (!document.fullscreenElement) {
      await containerRef.current.requestFullscreen()
      setFullscreen(true)
    } else {
      await document.exitFullscreen()
      setFullscreen(false)
    }
  }, [])

  const formatTime = (s: number) => {
    if (!isFinite(s) || s < 0) return '0:00'
    const m = Math.floor(s / 60)
    const sec = Math.floor(s % 60)
    return `${m}:${sec.toString().padStart(2, '0')}`
  }

  // 监听 video 元素事件
  useEffect(() => {
    const video = videoRef.current
    if (!video) return

    const onPlay = () => setPlaying(true)
    const onPause = () => setPlaying(false)
    const onTimeupdate = () => {
      setCurrentTime(video.currentTime)
      onTimeUpdate?.(video.currentTime)
    }
    const onDurationchange = () => {
      setDuration(video.duration)
      onDurationChange?.(video.duration)
    }
    const onVolumechange = () => {
      setVolume(video.volume)
      setMuted(video.muted)
    }
    const onError = () => {
      const mediaError = video.error
      if (!mediaError) return

      // 错误码 4 = MEDIA_ERR_SRC_NOT_SUPPORTED
      // 很多 .mp4 文件实际内容是 FLV（录制时直接下载 FLV 流但扩展名写了 .mp4）
      // 原生播放失败时，自动降级到 flv.js 重试
      if (mediaError.code === 4 && !flvMode) {
        console.warn('[VideoPlayer] 原生播放失败(错误码4)，尝试 flv.js 降级播放')
        setFlvMode(true)
        return
      }

      const msg = mediaError
        ? `视频加载失败 (错误码: ${mediaError.code})`
        : '视频加载失败'
      setError(msg)
      console.error('[VideoPlayer] video error:', mediaError)
    }

    video.addEventListener('play', onPlay)
    video.addEventListener('pause', onPause)
    video.addEventListener('timeupdate', onTimeupdate)
    video.addEventListener('durationchange', onDurationchange)
    video.addEventListener('volumechange', onVolumechange)
    video.addEventListener('error', onError)

    return () => {
      video.removeEventListener('play', onPlay)
      video.removeEventListener('pause', onPause)
      video.removeEventListener('timeupdate', onTimeupdate)
      video.removeEventListener('durationchange', onDurationchange)
      video.removeEventListener('volumechange', onVolumechange)
      video.removeEventListener('error', onError)
    }
  }, [onTimeUpdate, onDurationChange, flvMode])

  useEffect(() => {
    const handleFullscreenChange = () => {
      setFullscreen(!!document.fullscreenElement)
    }
    document.addEventListener('fullscreenchange', handleFullscreenChange)
    return () => document.removeEventListener('fullscreenchange', handleFullscreenChange)
  }, [])

  // Handle external seekTime prop
  useEffect(() => {
    if (seekTime == null) return
    const video = videoRef.current
    if (!video) return
    const timeSec = seekTime / 1000
    if (flvMode && flvPlayerRef.current) {
      flvPlayerRef.current.currentTime = timeSec
    }
    video.currentTime = timeSec
  }, [seekTime, flvMode])

  const handleMouseMove = useCallback(() => {
    setShowControls(true)
    clearTimeout(hideTimerRef.current)
    hideTimerRef.current = setTimeout(() => {
      if (playing) setShowControls(false)
    }, 3000)
  }, [playing])

  // flv.js 模式下不设置 src 属性（由 flv.js 管理），原生模式通过 src 加载
  const videoSrc = flvMode ? undefined : src

  return (
    <div
      ref={containerRef}
      className={`relative bg-black rounded-lg overflow-hidden group ${className}`}
      onMouseMove={handleMouseMove}
      onMouseLeave={() => playing && setShowControls(false)}
    >
      <video
        ref={videoRef}
        src={videoSrc}
        poster={poster}
        className="w-full h-full object-contain cursor-pointer"
        onClick={togglePlay}
        playsInline
        preload="metadata"
      />

      {/* Play/Pause overlay */}
      {!playing && !error && (
        <div
          className="absolute inset-0 flex items-center justify-center bg-black/20 cursor-pointer"
          onClick={togglePlay}
        >
          <div className="w-16 h-16 rounded-full bg-white/90 flex items-center justify-center shadow-lg">
            <PlayIcon className="w-8 h-8 text-black ml-1" />
          </div>
        </div>
      )}

      {/* Error state */}
      {error && (
        <div className="absolute inset-0 flex items-center justify-center bg-black/80 text-white/70 text-sm px-4 text-center">
          <div>
            <div className="text-lg mb-1">&#9888;</div>
            <div>{error}</div>
            {flvMode && <div className="text-xs mt-1 text-white/40">FLV 格式需要 flv.js 解码</div>}
          </div>
        </div>
      )}

      {/* Controls bar */}
      <div
        className={`absolute bottom-0 left-0 right-0 bg-gradient-to-t from-black/90 via-black/50 to-transparent px-3 pt-8 pb-2 transition-opacity duration-300 ${
          showControls ? 'opacity-100' : 'opacity-0 pointer-events-none'
        }`}
      >
        {/* Progress bar */}
        <Slider
          value={[currentTime]}
          max={duration || 100}
          step={0.1}
          onValueChange={handleSeek}
          className="mb-2 [&_[role=slider]]:w-3 [&_[role=slider]]:h-3 [&_[role=slider]]:bg-white"
        />

        <div className="flex items-center justify-between text-white text-xs">
          <div className="flex items-center gap-3">
            <button onClick={togglePlay} className="hover:text-primary transition-colors" type="button">
              {playing ? <PauseIcon className="w-4 h-4" /> : <PlayIcon className="w-4 h-4" />}
            </button>

            <button onClick={toggleMute} className="hover:text-primary transition-colors" type="button">
              {muted || volume === 0 ? <VolumeXIcon className="w-4 h-4" /> : <Volume2Icon className="w-4 h-4" />}
            </button>

            <div className="w-20">
              <Slider
                value={[muted ? 0 : volume]}
                max={1}
                step={0.05}
                onValueChange={handleVolumeChange}
                className="[&_[role=slider]]:w-2.5 [&_[role=slider]]:h-2.5 [&_[role=slider]]:bg-white"
              />
            </div>

            <span className="text-white/80 font-mono tabular-nums">
              {formatTime(currentTime)} / {formatTime(duration)}
            </span>
          </div>

          <button onClick={toggleFullscreen} className="hover:text-primary transition-colors" type="button">
            {fullscreen ? <MinimizeIcon className="w-4 h-4" /> : <MaximizeIcon className="w-4 h-4" />}
          </button>
        </div>
      </div>
    </div>
  )
}
