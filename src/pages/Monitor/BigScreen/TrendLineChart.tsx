import { useMemo } from 'react'
import { LineChart, Line, XAxis, YAxis, CartesianGrid, ResponsiveContainer, Tooltip } from 'recharts'

interface TrendPoint {
  time: string
  value: number
}

interface TrendLineChartProps {
  data: TrendPoint[]
  dataKey?: string
  color?: string
  label?: string
}

export default function TrendLineChart({
  data,
  dataKey = 'value',
  color = '#3b82f6',
  label = '值',
}: TrendLineChartProps) {
  const chartData = useMemo(() => {
    if (data.length === 0) return []
    // 最多显示 30 个点，均匀采样
    if (data.length <= 30) return data
    const step = Math.floor(data.length / 30)
    const sampled: TrendPoint[] = []
    for (let i = 0; i < data.length; i += step) {
      sampled.push(data[i])
    }
    if (sampled[sampled.length - 1]?.time !== data[data.length - 1]?.time) {
      sampled.push(data[data.length - 1])
    }
    return sampled
  }, [data])

  if (chartData.length === 0) {
    return (
      <div className="flex items-center justify-center h-full text-white/30 text-sm">
        暂无趋势数据
      </div>
    )
  }

  return (
    <ResponsiveContainer width="100%" height="100%">
      <LineChart data={chartData} margin={{ top: 5, right: 10, left: -20, bottom: 0 }}>
        <CartesianGrid strokeDasharray="3 3" stroke="rgba(255,255,255,0.06)" />
        <XAxis
          dataKey="time"
          tick={{ fill: 'rgba(255,255,255,0.4)', fontSize: 10 }}
          axisLine={{ stroke: 'rgba(255,255,255,0.1)' }}
          tickLine={false}
          interval="preserveStartEnd"
        />
        <YAxis
          tick={{ fill: 'rgba(255,255,255,0.4)', fontSize: 10 }}
          axisLine={false}
          tickLine={false}
          width={45}
        />
        <Tooltip
          contentStyle={{
            background: 'rgba(17,24,39,0.9)',
            border: '1px solid rgba(255,255,255,0.1)',
            borderRadius: '8px',
            fontSize: '12px',
          }}
          labelStyle={{ color: 'rgba(255,255,255,0.6)' }}
        />
        <Line
          type="monotone"
          dataKey={dataKey}
          stroke={color}
          strokeWidth={2}
          dot={false}
          activeDot={{ r: 3, fill: color }}
        />
      </LineChart>
    </ResponsiveContainer>
  )
}

export type { TrendPoint }