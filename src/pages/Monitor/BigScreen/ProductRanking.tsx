import { useMemo } from 'react'

interface ProductRankingProps {
  products: ProductSaleStat[]
}

export default function ProductRanking({ products }: ProductRankingProps) {
  const sorted = useMemo(() => {
    return [...products]
      .sort((a, b) => b.paidAmount - a.paidAmount)
      .slice(0, 10)
  }, [products])

  if (sorted.length === 0) {
    return (
      <div className="flex items-center justify-center h-full text-white/30 text-[10px]">
        暂无商品数据
      </div>
    )
  }

  const maxAmount = sorted[0]?.paidAmount || 1

  return (
    <div className="space-y-1">
      <div className="grid grid-cols-[1fr_40px_60px_65px] gap-1 text-[9px] text-white/40 px-1">
        <span>商品名称</span>
        <span className="text-right">销量</span>
        <span className="text-right">已付款</span>
        <span className="text-right">销售额</span>
      </div>
      {sorted.map((product, index) => {
        const barWidth = maxAmount > 0 ? (product.paidAmount / maxAmount) * 100 : 0
        return (
          <div
            key={product.productId}
            className="grid grid-cols-[1fr_40px_60px_65px] gap-1 items-center text-[10px] px-1 py-0.5 rounded hover:bg-white/5 transition-colors"
          >
            <div className="flex items-center gap-1 min-w-0">
              <span className={`w-3 text-center font-bold ${index < 3 ? 'text-yellow-400' : 'text-white/30'}`}>
                {index + 1}
              </span>
              <div className="flex-1 min-w-0 relative h-4 flex items-center">
                <div
                  className="absolute left-0 top-0 bottom-0 rounded-r bg-gradient-to-r from-blue-500/30 to-blue-500/10"
                  style={{ width: `${barWidth}%` }}
                />
                <span className="relative truncate block pl-1 text-white/80 text-[10px]">
                  {product.productTitle || '未知商品'}
                </span>
              </div>
            </div>
            <span className="text-right text-white/50 tabular-nums">{product.quantity}</span>
            <span className="text-right text-emerald-400 tabular-nums font-medium">{product.paidQuantity}</span>
            <span className="text-right text-white tabular-nums font-medium text-[10px]">¥{product.paidAmount.toFixed(0)}</span>
          </div>
        )
      })}
    </div>
  )
}