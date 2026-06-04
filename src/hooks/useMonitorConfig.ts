import { useState, useEffect, useCallback } from 'react'
import { IPC_CHANNELS } from 'shared/ipcChannels'

const DEFAULT_CONFIG: MonitorConfig = {
  liveCheckInterval: 30,
  contentCheckInterval: 3600,
}

export function useMonitorConfig() {
  const [config, setConfig] = useState<MonitorConfig>(DEFAULT_CONFIG)
  const [loading, setLoading] = useState(true)

  const load = useCallback(async () => {
    try {
      const c = await window.ipcRenderer.invoke(IPC_CHANNELS.app.loadMonitorConfig)
      if (c) setConfig(c)
    } catch {
      // Use defaults
    }
    setLoading(false)
  }, [])

  const save = useCallback(async (cfg: MonitorConfig) => {
    await window.ipcRenderer.invoke(IPC_CHANNELS.app.saveMonitorConfig, cfg)
    setConfig(cfg)
  }, [])

  useEffect(() => {
    load()
  }, [load])

  return { config, loading, save, load }
}
