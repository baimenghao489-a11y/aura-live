import { useEffect, useRef, useState } from 'react'
import { GiftIcon, MessageCircleIcon, UserPlusIcon, ShoppingCartIcon, HeartIcon } from 'lucide-react'

interface OrderItem {
  id: string
  type: 'order' | 'comment' | 'gift' | 'follow'
  content: string
  amount?: number
  user?: string
  time: number
}

interface OrderFeedProps {
  orders: OrderItem[]
}

const typeConfig = {
  order: { icon: <ShoppingCartIcon className="h-2.5 w-2.5" />, color: 'text-yellow-400', bg: 'bg-yellow-500/10' },
  comment: { icon: <MessageCircleIcon className="h-2.5 w-2.5" />, color: 'text-blue-400', bg: 'bg-blue-500/10' },
  gift: { icon: <GiftIcon className="h-2.5 w-2.5" />, color: 'text-pink-400', bg: 'bg-pink-500/10' },
  follow: { icon: <UserPlusIcon className="h-2.5 w-2.5" />, color: 'text-purple-400', bg: 'bg-purple-500/10' },
}

export default function OrderFeed({ orders }: OrderFeedProps) {
  const scrollRef = useRef<HTMLDivElement>(null)
  const [autoScroll, setAutoScroll] = useState(true)

  useEffect(() => {
    if (autoScroll && scrollRef.current) {
      scrollRef.current.scrollTop = scrollRef.current.scrollHeight
    }
  }, [orders.length, autoScroll])

  const handleScroll = () => {
    if (!scrollRef.current) return
    const el = scrollRef.current
    const atBottom = el.scrollHeight - el.scrollTop - el.clientHeight < 30
    setAutoScroll(atBottom)
  }

  return (
    <div
      ref={scrollRef}
      onScroll={handleScroll}
      className="h-full overflow-y-auto scrollbar-thin space-y-0.5 pr-1"
    >
      {orders.length === 0 && (
        <div className="flex items-center justify-center h-full text-white/30 text-[10px]">
          等待实时数据...
        </div>
      )}
      {orders.map((item, i) => {
        const cfg = typeConfig[item.type]
        return (
          <div
            key={`${item.id}-${i}`}
            className={`flex items-center gap-1.5 text-[10px] px-1.5 py-0.5 rounded ${cfg.bg} animate-in slide-in-from-right duration-300`}
          >
            <span className={cfg.color}>{cfg.icon}</span>
            {item.user && <span className="text-white/50 font-medium truncate max-w-[60px]">{item.user}</span>}
            <span className="text-white/70 truncate flex-1">{item.content}</span>
            {item.amount != null && item.amount > 0 && (
              <span className="text-yellow-400 font-bold tabular-nums flex-shrink-0">¥{item.amount}</span>
            )}
          </div>
        )
      })}
    </div>
  )
}

export type { OrderItem }