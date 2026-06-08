import { useCallback, useRef } from 'react'

interface SliderProps {
  value: number[]
  max?: number
  min?: number
  step?: number
  className?: string
  onValueChange: (value: number[]) => void
}

export function Slider({ value, max = 100, min = 0, step = 1, className = '', onValueChange }: SliderProps) {
  const trackRef = useRef<HTMLDivElement>(null)

  const getValueFromPosition = useCallback((clientX: number) => {
    if (!trackRef.current) return value[0]
    const rect = trackRef.current.getBoundingClientRect()
    const ratio = Math.max(0, Math.min(1, (clientX - rect.left) / rect.width))
    const raw = min + ratio * (max - min)
    const stepped = Math.round((raw - min) / step) * step + min
    return Math.max(min, Math.min(max, stepped))
  }, [max, min, step, value])

  const handleMouseDown = useCallback((e: React.MouseEvent) => {
    e.preventDefault()
    const newVal = getValueFromPosition(e.clientX)
    onValueChange([newVal])

    const handleMouseMove = (ev: MouseEvent) => {
      const v = getValueFromPosition(ev.clientX)
      onValueChange([v])
    }

    const handleMouseUp = () => {
      document.removeEventListener('mousemove', handleMouseMove)
      document.removeEventListener('mouseup', handleMouseUp)
    }

    document.addEventListener('mousemove', handleMouseMove)
    document.addEventListener('mouseup', handleMouseUp)
  }, [getValueFromPosition, onValueChange])

  const ratio = max === min ? 0 : (value[0] - min) / (max - min)

  return (
    <div
      ref={trackRef}
      className={`relative h-1.5 bg-white/20 rounded-full cursor-pointer group ${className}`}
      onMouseDown={handleMouseDown}
      role="slider"
      tabIndex={0}
      aria-valuemin={min}
      aria-valuemax={max}
      aria-valuenow={value[0]}
    >
      <div
        className="absolute inset-y-0 left-0 bg-primary rounded-full"
        style={{ width: `${ratio * 100}%` }}
      />
      <div
        className="absolute top-1/2 -translate-y-1/2 -translate-x-1/2 w-3 h-3 bg-white rounded-full shadow opacity-0 group-hover:opacity-100 transition-opacity"
        style={{ left: `${ratio * 100}%` }}
      />
    </div>
  )
}
