import { useEffect, useState } from 'react'
import { Package } from 'lucide-react'
import { AccountSwitcher } from './AccountSwitcher'

export function Header() {
  const [now, setNow] = useState(new Date())
  useEffect(() => {
    const timer = setInterval(() => setNow(new Date()), 1000)
    return () => clearInterval(timer)
  }, [])

  return (
    <header className="w-full bg-white shadow-xs px-6 flex h-16 items-center justify-between">
      <div className="flex items-center gap-3">
        <Package className="h-6 w-6 text-primary" />
        <h1 className="text-lg font-semibold text-gray-800 sm:text-xl">灵犀</h1>
      </div>

      <div className="flex items-center gap-4">
        <span className="text-sm text-muted-foreground tabular-nums">
          {now.toLocaleDateString()} {now.toLocaleTimeString()}
        </span>
        <AccountSwitcher />
      </div>
    </header>
  )
}
