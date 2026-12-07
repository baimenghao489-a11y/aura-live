import { CookieIcon, EyeIcon, EyeOffIcon, RefreshCwIcon, SaveIcon, AlertCircleIcon, CheckCircle2Icon } from 'lucide-react'
import { useEffect, useState } from 'react'
import { IPC_CHANNELS } from 'shared/ipcChannels'
import { Button } from '@/components/ui/button'
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/components/ui/card'
import { Textarea } from '@/components/ui/textarea'
import { Badge } from '@/components/ui/badge'
import { useToast } from '@/hooks/useToast'

interface CookieInfo {
  cookie: string
  updatedAt: number | null
  exists: boolean
}

export function DouyinCookieSetting() {
  const [cookieInfo, setCookieInfo] = useState<CookieInfo | null>(null)
  const [editValue, setEditValue] = useState('')
  const [showCookie, setShowCookie] = useState(false)
  const [isLoading, setIsLoading] = useState(false)
  const { toast } = useToast()

  const loadCookieInfo = async () => {
    try {
      const info = await window.ipcRenderer.invoke(IPC_CHANNELS.douyinCookie.get)
      setCookieInfo(info)
      setEditValue(info.cookie)
    } catch {
      // ignore
    }
  }

  useEffect(() => {
    loadCookieInfo()
  }, [])

  const handleSave = async () => {
    setIsLoading(true)
    try {
      await window.ipcRenderer.invoke(IPC_CHANNELS.douyinCookie.set, editValue)
      toast.success('抖音 Cookie 已保存')
      await loadCookieInfo()
    } catch {
      toast.error('保存抖音 Cookie 失败')
    } finally {
      setIsLoading(false)
    }
  }

  const handleRefresh = async () => {
    setIsLoading(true)
    try {
      await loadCookieInfo()
      toast.success('已刷新 Cookie 状态')
    } catch {
      toast.error('获取 Cookie 状态失败')
    } finally {
      setIsLoading(false)
    }
  }

  const formatTime = (ts: number | null) => {
    if (!ts) return '未知'
    return new Date(ts).toLocaleString('zh-CN')
  }

  const cookiePreview = (cookie: string) => {
    if (!cookie) return ''
    // 只显示前40个字符和尾部sessionid的部分
    const parts = cookie.split(';').map(s => s.trim()).filter(Boolean)
    if (parts.length <= 3) return cookie
    return parts.slice(0, 2).join('; ') + '; ... ; ' + parts.slice(-1).join('; ')
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <CookieIcon className="h-5 w-5" />
          抖音 Cookie
        </CardTitle>
        <CardDescription>
          用于直播间监控 API 和 WebSocket 连接的登录态。连接抖店中控台后会自动提取，也可手动设置。
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        {/* 状态指示 */}
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-3">
            {cookieInfo?.exists ? (
              <Badge variant="default" className="bg-green-600 gap-1">
                <CheckCircle2Icon className="h-3 w-3" />
                已存在
              </Badge>
            ) : cookieInfo !== null ? (
              <Badge variant="secondary" className="gap-1">
                <AlertCircleIcon className="h-3 w-3" />
                未设置
              </Badge>
            ) : (
              <Badge variant="outline" className="gap-1">
                <RefreshCwIcon className="h-3 w-3 animate-spin" />
                加载中
              </Badge>
            )}
            {cookieInfo?.exists && (
              <span className="text-xs text-muted-foreground">
                最后更新: {formatTime(cookieInfo.updatedAt)}
              </span>
            )}
          </div>
          <Button variant="outline" size="sm" onClick={handleRefresh} disabled={isLoading}>
            <RefreshCwIcon className={`h-4 w-4 mr-1 ${isLoading ? 'animate-spin' : ''}`} />
            刷新
          </Button>
        </div>

        {/* 内容预览/编辑 */}
        <div className="space-y-2">
          <div className="flex items-center justify-between">
            <label className="text-sm font-medium">Cookie 内容</label>
            <div className="flex gap-1">
              <Button
                variant="ghost"
                size="sm"
                className="h-7 px-2 text-xs"
                onClick={() => setShowCookie(!showCookie)}
              >
                {showCookie ? (
                  <><EyeOffIcon className="h-3 w-3 mr-1" />隐藏</>
                ) : (
                  <><EyeIcon className="h-3 w-3 mr-1" />显示</>
                )}
              </Button>
            </div>
          </div>

          {cookieInfo?.exists && !showCookie && (
            <div className="rounded-md border bg-muted/30 px-3 py-2 text-xs font-mono text-muted-foreground break-all select-all">
              {cookiePreview(cookieInfo.cookie)}
            </div>
          )}

          <Textarea
            value={editValue}
            onChange={e => setEditValue(e.target.value)}
            placeholder="粘贴抖音 Cookie 字符串，或连接中控台后自动获取"
            className={`font-mono text-xs min-h-[80px] ${!showCookie && cookieInfo?.exists ? 'hidden' : ''}`}
            spellCheck={false}
          />

          <div className="text-xs text-muted-foreground space-y-1">
            <p className="font-medium text-foreground">如何正确获取完整 Cookie？</p>
            <p><span className="text-orange-500 font-bold">⚠ 不要用</span><code className="mx-1 px-1 py-0.5 bg-muted rounded text-[10px]">document.cookie</code>（拿不到 HttpOnly 的登录态）</p>
            <p>正确方法（二选一）：</p>
            <ol className="list-decimal list-inside space-y-1 pl-2">
              <li>
                <strong>从 Network 复制</strong>：F12 → Network → 刷新页面 → 点击任意请求 →
                <span className="text-blue-500">Request Headers</span> 中找到
                <code className="mx-1 px-1 py-0.5 bg-muted rounded text-[10px] select-all">Cookie</code>
                → 右键复制全部值
              </li>
              <li>
                <strong>从 Application 复制 (推荐)</strong>：F12 → Application →
                <span className="text-blue-500">Storage → Cookies → live.douyin.com</span>
                → 双击表格里的值一个个复制不方便，建议用
                <code className="mx-1 px-1 py-0.5 bg-muted rounded text-[10px]">Copy as cURL</code>
                再提取 Cookie 头，或者直接使用方案 A：连接抖店中控台后自动获取
              </li>
            </ol>
          </div>
        </div>

        <div className="flex gap-2">
          <Button onClick={handleSave} disabled={isLoading}>
            <SaveIcon className="h-4 w-4 mr-1" />
            保存
          </Button>
        </div>
      </CardContent>
    </Card>
  )
}
