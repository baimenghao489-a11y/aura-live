import { useMemoizedFn } from 'ahooks'
import { BanIcon, TrashIcon, PlusIcon, XIcon } from 'lucide-react'
import { useState } from 'react'
import { IPC_CHANNELS } from 'shared/ipcChannels'
import { useAccounts } from '@/hooks/useAccounts'
import { useCurrentLiveControl } from '@/hooks/useLiveControl'
import { useToast } from '@/hooks/useToast'
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '../../../components/ui/alert-dialog'
import { Button } from '../../../components/ui/button'
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '../../../components/ui/card'
import { Input } from '../../../components/ui/input'
import { Label } from '../../../components/ui/label'
import { Textarea } from '../../../components/ui/textarea'
import { Badge } from '../../../components/ui/badge'

const PRESET_TAGS = ['电商', '美妆', '游戏', '带货', '娱乐', '教育', '美食', '穿搭', '数码', '母婴', '户外', '音乐', '健身', '宠物']

export function AccountSetting() {
  const { accounts, removeAccount, currentAccountId } = useAccounts()
  const [isDeleteDialogOpen, setIsDeleteDialogOpen] = useState(false)
  const { toast } = useToast()
  const isConnected = useCurrentLiveControl(context => context.isConnected)
  const currentAccount = accounts.find(acc => acc.id === currentAccountId)

  // 标签状态
  const [tags, setTags] = useState<string[]>(currentAccount?.tags || [])
  const [contentStyle, setContentStyle] = useState(currentAccount?.contentStyle || '')
  const [newTag, setNewTag] = useState('')

  const handleAddTag = useMemoizedFn((tag: string) => {
    if (!tag.trim() || tags.includes(tag.trim())) return
    const newTags = [...tags, tag.trim()]
    setTags(newTags)
    saveTags(newTags, contentStyle)
  })

  const handleRemoveTag = useMemoizedFn((tag: string) => {
    const newTags = tags.filter(t => t !== tag)
    setTags(newTags)
    saveTags(newTags, contentStyle)
  })

  const handleContentStyleChange = useMemoizedFn((value: string) => {
    setContentStyle(value)
    saveTags(tags, value)
  })

  const saveTags = useMemoizedFn(async (newTags: string[], style: string) => {
    try {
      await window.ipcRenderer.invoke(IPC_CHANNELS.account.updateAccount, currentAccountId, { tags: newTags, contentStyle: style })
    } catch {}
  })

  const handleDeleteAccount = useMemoizedFn(async () => {
    if (currentAccountId === 'default') return
    // 先断开连接
    if (isConnected === 'connected') {
      await window.ipcRenderer.invoke(IPC_CHANNELS.tasks.liveControl.disconnect, currentAccountId)
    }
    removeAccount(currentAccountId)
    setIsDeleteDialogOpen(false)
    toast.success('删除账号成功')
  })

  return (
    <div className="space-y-6">
      {/* 内容标签 */}
      <Card>
        <CardHeader>
          <CardTitle>内容标签</CardTitle>
          <CardDescription>为账号设置标签和风格，用于自动匹配内容</CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <div>
            <Label className="text-sm font-medium mb-2 block">标签</Label>
            <div className="flex flex-wrap gap-1.5 mb-3">
              {tags.map(tag => (
                <Badge key={tag} variant="secondary" className="gap-1 pr-1">
                  {tag}
                  <button onClick={() => handleRemoveTag(tag)} className="ml-0.5 hover:text-destructive">
                    <XIcon className="h-3 w-3" />
                  </button>
                </Badge>
              ))}
              {tags.length === 0 && (
                <span className="text-xs text-muted-foreground">暂无标签，从下方预设中选择或自定义添加</span>
              )}
            </div>
            <div className="flex gap-2 mb-3">
              <Input
                placeholder="输入自定义标签"
                value={newTag}
                onChange={e => setNewTag(e.target.value)}
                onKeyDown={e => { if (e.key === 'Enter') { handleAddTag(newTag); setNewTag('') } }}
                className="h-8 text-sm max-w-[200px]"
              />
              <Button variant="outline" size="sm" className="h-8" onClick={() => { handleAddTag(newTag); setNewTag('') }}>
                <PlusIcon className="h-3 w-3 mr-1" />
                添加
              </Button>
            </div>
            <div className="flex flex-wrap gap-1.5">
              {PRESET_TAGS.filter(t => !tags.includes(t)).map(tag => (
                <button
                  key={tag}
                  onClick={() => handleAddTag(tag)}
                  className="text-xs px-2 py-0.5 rounded border border-dashed border-muted-foreground/30 text-muted-foreground hover:border-primary hover:text-primary transition-colors"
                >
                  + {tag}
                </button>
              ))}
            </div>
          </div>
          <div>
            <Label className="text-sm font-medium mb-2 block">内容风格</Label>
            <Textarea
              placeholder="描述这个账号的内容风格，例如：高端美妆带货，话术偏专业..."
              value={contentStyle}
              onChange={e => handleContentStyleChange(e.target.value)}
              rows={2}
              className="text-sm"
            />
          </div>
        </CardContent>
      </Card>

      {/* 删除账号 */}
      <Card>
      <CardHeader>
        <CardTitle>删除账号</CardTitle>
        <CardDescription>删除本地的账号配置，不会影响到抖店和百应</CardDescription>
      </CardHeader>
      <CardContent>
        <div className="flex items-center justify-between rounded-lg">
          <div className="flex items-center gap-2">
            <span className="text-sm text-muted-foreground">当前账号：</span>
            <span className="font-medium">{currentAccount?.name}</span>
          </div>
          {currentAccountId !== 'default' ? (
            isConnected === 'disconnected' ? (
              <Button
                variant="destructive"
                size="sm"
                className="gap-2"
                onClick={() => setIsDeleteDialogOpen(true)}
              >
                <TrashIcon className="h-4 w-4" />
                <span>删除账号</span>
              </Button>
            ) : (
              <Button variant="destructive" size="sm" className="gap-2" disabled>
                <TrashIcon className="h-4 w-4" />
                <span>请先断开中控台连接</span>
              </Button>
            )
          ) : (
            <Button disabled size="sm" className="gap-2">
              <BanIcon className="h-4 w-4" />
              <span>无法删除默认账号</span>
            </Button>
          )}
        </div>

        <AlertDialog open={isDeleteDialogOpen} onOpenChange={setIsDeleteDialogOpen}>
          <AlertDialogContent>
            <AlertDialogHeader>
              <AlertDialogTitle>确认删除该账号配置</AlertDialogTitle>
              <AlertDialogDescription>
                请确保该账号的所有任务都已停止，以免造成未知的错误
              </AlertDialogDescription>
            </AlertDialogHeader>
            <AlertDialogFooter>
              <AlertDialogCancel>取消</AlertDialogCancel>
              <AlertDialogAction onClick={handleDeleteAccount}>确认</AlertDialogAction>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>
      </CardContent>
    </Card>
    </div>
  )
}
