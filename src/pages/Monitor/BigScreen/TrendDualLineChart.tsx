import { LineChart, Line, XAxis, YAxis, CartesianGrid, ResponsiveContainer, Tooltip, Legend } from 'recharts'

interface MetricConfig {
  key: string
  label: string
  color: string
}

interface TrendDualLineChartProps {
  data: Array<{ time: string; [key: string]: any }>
  metrics: MetricConfig[]
}

export default function TrendDualLineChart({ data, metrics }: TrendDualLineChartProps) {
  if (data.length === 0) {
    return (
      <div className="flex items-center justify-center h-full text-white/20 text-sm">
        暂无趋势数据
      </div>
    )
  }

  // 第一个指标走左Y轴，第二个走右Y轴
  const leftMetric = metrics[0]
  const rightMetric = metrics[1]

  return (
    <ResponsiveContainer width="100%" height="100%">
      <LineChart data={data} margin={{ top: 10, right: 40, left: 0, bottom: 5 }}>
        <CartesianGrid strokeDasharray="3 3" stroke="rgba(255,255,255,0.05)" vertical={false} />
        <XAxis
          dataKey="time"
          tick={{ fill: 'rgba(255,255,255,0.4)', fontSize: 10 }}
          axisLine={{ stroke: 'rgba(255,255,255,0.1)' }}
          tickLine={false}
          interval="preserveStartEnd"
        />
        {leftMetric && (
          <YAxis
            yAxisId="left"
            orientation="left"
            tick={{ fill: 'rgba(255,255,255,0.4)', fontSize: 10 }}
            axisLine={false}
            tickLine={false}
            label={{ value: leftMetric.label, position: 'top', fill: 'rgba(255,255,255,0.4)', fontSize: 10, dy: -8 }}
          />
        )}
        {rightMetric && (
          <YAxis
            yAxisId="right"
            orientation="right"
            tick={{ fill: 'rgba(255,255,255,0.4)', fontSize: 10 }}
            axisLine={false}
            tickLine={false}
            label={{ value: rightMetric.label, position: 'top', fill: 'rgba(255,255,255,0.4)', fontSize: 10, dy: -8 }}
          />
        )}
        <Tooltip
          contentStyle={{
            background: 'rgba(17,24,39,0.95)',
            border: '1px solid rgba(255,255,255,0.1)',
            borderRadius: '8px',
            fontSize: '12px',
          }}
          labelStyle={{ color: 'rgba(255,255,255,0.6)' }}
        />
        {leftMetric && (
          <Line
            yAxisId="left"
            type="monotone"
            dataKey={leftMetric.key}
            name={leftMetric.label}
            stroke={leftMetric.color}
            strokeWidth={2}
            dot={false}
            activeDot={{ r: 3, fill: leftMetric.color }}
          />
        )}
        {rightMetric && (
          <Line
            yAxisId="right"
            type="monotone"
            dataKey={rightMetric.key}
            name={rightMetric.label}
            stroke={rightMetric.color}
            strokeWidth={2}
            dot={false}
            activeDot={{ r: 3, fill: rightMetric.color }}
          />
        )}
      </LineChart>
    </ResponsiveContainer>
  )
}