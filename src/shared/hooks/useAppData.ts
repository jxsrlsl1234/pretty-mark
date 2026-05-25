import { useCallback, useEffect, useState } from 'react'
import type { ActiveTabGroup, AppData } from '../types'
import { sendMessage, onStorageChanged } from '../messaging'

export function useAppData() {
  const [data, setData] = useState<AppData | null>(null)
  const [loading, setLoading] = useState(true)

  const refresh = useCallback(async () => {
    const result = await sendMessage<AppData>({ type: 'GET_APP_DATA' })
    setData(result)
    setLoading(false)
  }, [])

  useEffect(() => {
    void refresh()
    return onStorageChanged(() => void refresh())
  }, [refresh])

  const save = useCallback(
    async (partial: Partial<AppData>) => {
      const result = await sendMessage<AppData>({ type: 'SAVE_APP_DATA', payload: partial })
      setData(result)
      return result
    },
    [],
  )

  return { data, loading, refresh, save }
}

export function useActiveTabGroups() {
  const [groups, setGroups] = useState<ActiveTabGroup[]>([])

  const refresh = useCallback(async () => {
    const result = await sendMessage<ActiveTabGroup[]>({ type: 'GET_ACTIVE_TAB_GROUPS' })
    setGroups(result ?? [])
  }, [])

  useEffect(() => {
    void refresh()
    const interval = setInterval(() => void refresh(), 3000)
    return () => clearInterval(interval)
  }, [refresh])

  return { groups, refresh }
}
