import { useEffect, useRef, useState } from 'react'

interface MetricCardProps {
  label: string
  value: number
  prefix?: string
  suffix?: string
  color?: string
  format?: 'number' | 'currency' | 'percent' | 'time'
  decimals?: number
}

function formatNumber(n: number): string {
  if (n >= 100000000) return (n / 100000000).toFixed(1) + '亿'
  if (n >= 10000) return (n / 10000).toFixed(1) + '万'
  return n.toLocaleString()
}

function formatValue(value: number, format: MetricCardProps['format'], decimals: number): string {
  switch (format) {
    case 'currency':
      return `¥${value.toFixed(decimals)}`
    case 'percent':
      return `${value.toFixed(decimals)}%`
    case 'time': {
      const h = Math.floor(value / 3600)
      const m = Math.floor((value % 3600) / 60)
      const s = Math.floor(value % 60)
      if (h > 0) return `${h}时${m}分`
      if (m > 0) return `${m}分${s}秒`
      return `${s}秒`
    }
    case 'number':
    default:
      return formatNumber(value)
  }
}

export default function MetricCard({
  label,
  value,
  prefix = '',
  suffix = '',
  color = 'text-white',
  format = 'number',
  decimals = 0,
}: MetricCardProps) {
  const [displayValue, setDisplayValue] = useState(0)
  const prevValueRef = useRef(0)
  const rafRef = useRef<number>()

  useEffect(() => {
    const start = prevValueRef.current
    const end = value
    const duration = 800
    const startTime = performance.now()

    if (start === end) {
      setDisplayValue(end)
      return
    }

    const animate = (now: number) => {
      const elapsed = now - startTime
      const progress = Math.min(elapsed / duration, 1)
      // easeOutCubic
      const eased = 1 - Math.pow(1 - progress, 3)
      const current = start + (end - start) * eased
      setDisplayValue(current)

      if (progress < 1) {
        rafRef.current = requestAnimationFrame(animate)
      } else {
        setDisplayValue(end)
        prevValueRef.current = end
      }
    }

    rafRef.current = requestAnimationFrame(animate)
    return () => {
      if (rafRef.current) cancelAnimationFrame(rafRef.current)
    }
  }, [value])

  const displayText = prefix + formatValue(displayValue, format, decimals) + suffix

  return (
    <div className={`rounded-xl bg-white/5 border border-white/10 p-4 text-center backdrop-blur-sm ${color}`}>
      <div className="text-xs font-medium text-white/50 mb-1.5 tracking-wide uppercase">{label}</div>
      <div className="text-3xl font-bold tabular-nums tracking-tight leading-none">
        {displayText}
      </div>
    </div>
  )
}