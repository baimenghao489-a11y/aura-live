import { PieChart, Pie, Cell, ResponsiveContainer, Tooltip } from 'recharts'

interface TrafficPieChartProps {
  data: Array<{ name: string; value: number; pv?: number }>
}

const COLORS = [
  { fill: '#3b82f6', label: '直播推荐' },
  { fill: '#8b5cf6', label: '关注/广场' },
  { fill: '#f97316', label: '搜索' },
  { fill: '#22c55e', label: '短视频引流' },
  { fill: '#6b7280', label: '其他' },
]

const RADIAN = Math.PI / 180

function renderCustomizedLabel({ cx, cy, midAngle, innerRadius, outerRadius, percent, name }: any) {
  const radius = outerRadius + 30
  const x = cx + radius * Math.cos(-midAngle * RADIAN)
  const y = cy + radius * Math.sin(-midAngle * RADIAN)

  if (percent < 0.03) return null

  return (
    <text
      x={x}
      y={y}
      fill="rgba(255,255,255,0.7)"
      textAnchor={x > cx ? 'start' : 'end'}
      dominantBaseline="central"
      fontSize={11}
    >
      {`${name} ${(percent * 100).toFixed(0)}%`}
    </text>
  )
}

export default function TrafficPieChart({ data }: TrafficPieChartProps) {
  const chartData = data.filter(d => d.value > 0)

  if (chartData.length === 0) {
    return (
      <div className="flex items-center justify-center h-full text-white/30 text-sm">
        暂无流量数据
      </div>
    )
  }

  return (
    <ResponsiveContainer width="100%" height="100%">
      <PieChart>
        <Pie
          data={chartData}
          cx="50%"
          cy="50%"
          innerRadius={55}
          outerRadius={90}
          paddingAngle={2}
          dataKey="value"
          labelLine={false}
          label={renderCustomizedLabel}
        >
          {chartData.map((entry, index) => (
            <Cell
              key={entry.name}
              fill={COLORS[index % COLORS.length]?.fill || '#6b7280'}
              stroke="rgba(0,0,0,0.3)"
              strokeWidth={1}
            />
          ))}
        </Pie>
        <Tooltip
          contentStyle={{
            background: 'rgba(17,24,39,0.9)',
            border: '1px solid rgba(255,255,255,0.1)',
            borderRadius: '8px',
            fontSize: '12px',
          }}
          formatter={(value: number, _name: string) => [`${value.toFixed(1)}%`, '占比']}
        />
      </PieChart>
    </ResponsiveContainer>
  )
}