import { useEffect, useMemo, useState } from 'react'
import { useAppData } from '../shared/hooks/useAppData'
import { BookmarksTab } from './BookmarksTab'
import { TabGroupsTab } from './TabGroupsTab'
import { ClosePromptBanner } from './ClosePromptBanner'
import { SettingsPanel } from './SettingsPanel'

type TabKey = 'bookmarks' | 'tabgroups'

interface AppShellProps {
  mode: 'popup' | 'sidepanel'
}

export function AppShell({ mode }: AppShellProps) {
  const { data, loading, refresh, save } = useAppData()
  const [activeTab, setActiveTab] = useState<TabKey>('bookmarks')
  const [showSettings, setShowSettings] = useState(false)

  const tabGroupsBadgeCount = useMemo(() => {
    if (!data) return 0
    if (data.pendingPersistPrompt && !data.pendingPersistPrompt.dismissed) {
      return data.pendingPersistPrompt.groups.length
    }
    return 0
  }, [data])

  useEffect(() => {
    if (!data?.settings.openRestoreTabOnStartup) return
    if (tabGroupsBadgeCount > 0) setActiveTab('tabgroups')
  }, [data?.settings.openRestoreTabOnStartup, tabGroupsBadgeCount])

  if (loading || !data) {
    return (
      <div className={`app-shell ${mode === 'sidepanel' ? 'sidepanel' : ''}`}>
        <div className="loading">加载中...</div>
      </div>
    )
  }

  return (
    <div className={`app-shell ${mode === 'sidepanel' ? 'sidepanel' : ''}`}>
      <header className="app-header">
        <div className="app-title">Pretty Mark</div>
        <div className="header-actions">
          <button className="icon-btn" type="button" title="设置" onClick={() => setShowSettings(true)}>
            ⚙️
          </button>
        </div>
      </header>

      <nav className="tabs">
        <button
          className={`tab-btn ${activeTab === 'bookmarks' ? 'active' : ''}`}
          type="button"
          onClick={() => setActiveTab('bookmarks')}
        >
          书签
        </button>
        <button
          className={`tab-btn ${activeTab === 'tabgroups' ? 'active' : ''}`}
          type="button"
          onClick={() => setActiveTab('tabgroups')}
        >
          网页分组
          {tabGroupsBadgeCount > 0 && <span className="tab-badge">{tabGroupsBadgeCount}</span>}
        </button>
      </nav>

      <main className="app-content">
        <ClosePromptBanner data={data} onRefresh={() => void refresh()} />

        {activeTab === 'bookmarks' && <BookmarksTab data={data} onSave={save} />}
        {activeTab === 'tabgroups' && <TabGroupsTab data={data} onRefresh={() => void refresh()} />}
      </main>

      {showSettings && (
        <SettingsPanel data={data} onSave={save} onClose={() => setShowSettings(false)} />
      )}
    </div>
  )
}
