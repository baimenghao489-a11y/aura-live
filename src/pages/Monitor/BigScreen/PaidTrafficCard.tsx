import { DollarSignIcon, TrendingUpIcon, BarChart3Icon, TargetIcon } from 'lucide-react'

interface PaidTrafficCardProps {
  cost: number
  paidRatio: number
  directROI: number
  overallROI: number
  directGMV: number
  paidPV: number
}

function formatNumber(n: number): string {
  if (n >= 100000000) return (n / 100000000).toFixed(1) + '亿'
  if (n >= 10000) return (n / 10000).toFixed(1) + '万'
  return n.toLocaleString()
}

export default function PaidTrafficCard({
  cost,
  paidRatio,
  directROI,
  overallROI,
  directGMV,
  paidPV,
}: PaidTrafficCardProps) {
  const items = [
    {
      icon: <DollarSignIcon className="h-3 w-3" />,
      label: '投放消耗',
      value: `¥${cost.toFixed(0)}`,
      color: 'text-amber-400',
    },
    {
      icon: <BarChart3Icon className="h-3 w-3" />,
      label: '付费占比',
      value: `${paidRatio.toFixed(1)}%`,
      color: 'text-blue-400',
    },
    {
      icon: <TargetIcon className="h-3 w-3" />,
      label: '付费展示',
      value: formatNumber(paidPV),
      color: 'text-purple-400',
    },
    {
      icon: <TrendingUpIcon className="h-3 w-3" />,
      label: '直接ROI',
      value: directROI > 0 ? directROI.toFixed(2) : '-',
      color: 'text-emerald-400',
    },
    {
      icon: <TrendingUpIcon className="h-3 w-3" />,
      label: '整体ROI',
      value: overallROI > 0 ? overallROI.toFixed(2) : '-',
      color: 'text-green-400',
    },
    {
      icon: <DollarSignIcon className="h-3 w-3" />,
      label: '直接GMV',
      value: directGMV > 0 ? `¥${formatNumber(directGMV)}` : '-',
      color: 'text-yellow-400',
    },
  ]

  return (
    <div className="grid grid-cols-6 gap-2">
      {items.map(item => (
        <div
          key={item.label}
          className="rounded-lg bg-white/5 border border-white/10 p-2 text-center"
        >
          <div className="flex items-center justify-center gap-1 text-white/40 mb-0.5">
            {item.icon}
            <span className="text-[9px]">{item.label}</span>
          </div>
          <div className={`text-sm font-bold tabular-nums ${item.color}`}>{item.value}</div>
        </div>
      ))}
    </div>
  )
}