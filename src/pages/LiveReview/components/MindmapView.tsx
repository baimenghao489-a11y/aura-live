import { useMemo } from 'react'
import { ScrollArea } from '@/components/ui/scroll-area'

interface TreeNode {
  label: string
  children: TreeNode[]
  value?: string
}

interface MindmapViewProps {
  review: any
  record?: MonitorHistoryRecord | null
}

function buildTreeFromReview(review: any, record?: MonitorHistoryRecord | null): TreeNode {
  const root: TreeNode = {
    label: record?.hostName || '直播回顾',
    children: [],
  }

  if (review.overview) {
    const overviewNode: TreeNode = {
      label: '本场概览',
      value: review.overview,
      children: [],
    }
    root.children.push(overviewNode)
  }

  if (review.highlights) {
    const highlightsNode: TreeNode = {
      label: '数据亮点',
      value: review.highlights,
      children: [],
    }
    root.children.push(highlightsNode)
  }

  if (review.highlightMoments) {
    try {
      const moments = JSON.parse(review.highlightMoments)
      const momentsNode: TreeNode = {
        label: '高光时刻',
        children: moments.slice(0, 8).map((m: any) => ({
          label: m.title || m.type || '时刻',
          value: m.description || '',
          children: [],
        })),
      }
      root.children.push(momentsNode)
    } catch {}
  }

  if (review.improvements) {
    const improveNode: TreeNode = {
      label: '待改进点',
      value: review.improvements,
      children: [],
    }
    root.children.push(improveNode)
  }

  if (review.suggestions) {
    const suggestionsNode: TreeNode = {
      label: '优化建议',
      value: review.suggestions,
      children: [],
    }
    root.children.push(suggestionsNode)
  }

  if (record) {
    const dataNode: TreeNode = {
      label: '核心数据',
      children: [],
    }
    if (record.tradeStats) {
      dataNode.children.push({ label: 'GMV', value: `¥${record.tradeStats.paidGMV.toFixed(2)}`, children: [] })
      dataNode.children.push({ label: '订单数', value: `${record.tradeStats.paidOrders}`, children: [] })
    }
    if (record.conversionStats) {
      dataNode.children.push({ label: 'UV价值', value: `${record.conversionStats.uvValue}`, children: [] })
      dataNode.children.push({ label: '客单价', value: `¥${record.conversionStats.avgOrderPrice.toFixed(2)}`, children: [] })
    }
    if (dataNode.children.length > 0) {
      root.children.push(dataNode)
    }
  }

  return root
}

function TreeNodeComponent({ node, depth = 0 }: { node: TreeNode; depth?: number }) {
  const hasChildren = node.children.length > 0
  const color = ['#3b82f6', '#10b981', '#f59e0b', '#ef4444', '#8b5cf6', '#ec4899', '#06b6d4', '#84cc16'][depth % 8]

  return (
    <div className="flex flex-col items-center">
      <div className="relative flex flex-col items-center">
        {/* Node circle/badge */}
        <div
          className="rounded-lg px-3 py-1.5 text-xs font-medium text-white shadow-sm max-w-[180px] text-center"
          style={{ backgroundColor: color }}
        >
          <div className="truncate">{node.label}</div>
        </div>

        {/* Value subtitle */}
        {node.value && !hasChildren && (
          <div className="text-[10px] text-muted-foreground mt-1 max-w-[200px] text-center line-clamp-2">
            {node.value.replace(/<[^>]*>/g, '').slice(0, 80)}
          </div>
        )}

        {/* Children connector */}
        {hasChildren && (
          <>
            <div className="w-0.5 h-4 bg-border" />
            <div className="relative flex gap-6">
              {/* Horizontal connector */}
              {node.children.length > 1 && (
                <div
                  className="absolute top-0 left-[calc(50%-50%)] right-[calc(50%-50%)] h-0.5 bg-border"
                  style={{
                    left: `${100 / (node.children.length * 2)}%`,
                    right: `${100 / (node.children.length * 2)}%`,
                  }}
                />
              )}
              {node.children.map((child, i) => (
                <div key={i} className="flex flex-col items-center relative">
                  {/* Vertical connector */}
                  <div className="w-0.5 h-4 bg-border" />
                  <TreeNodeComponent node={child} depth={depth + 1} />
                </div>
              ))}
            </div>
          </>
        )}
      </div>
    </div>
  )
}

export default function MindmapView({ review, record }: MindmapViewProps) {
  const tree = useMemo(() => buildTreeFromReview(review, record), [review, record])

  return (
    <ScrollArea className="h-full">
      <div className="flex justify-center py-8 px-4 min-h-[500px]">
        <div className="inline-block">
          <TreeNodeComponent node={tree} />
        </div>
      </div>
      {review.suggestions && (
        <div className="p-4 border-t">
          <div className="text-xs text-muted-foreground mb-2">💡 点击节点查看详情。完整的优化建议和数据分析请查看「详细总结」标签页。</div>
        </div>
      )}
    </ScrollArea>
  )
}
