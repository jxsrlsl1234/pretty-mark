import type { AppData, RestoreWindowMode, UserSettings } from '../shared/types'

interface SettingsPanelProps {
  data: AppData
  onSave: (partial: Partial<AppData>) => Promise<AppData>
  onClose: () => void
}

export function SettingsPanel({ data, onSave, onClose }: SettingsPanelProps) {
  const settings = data.settings

  const updateSetting = async <K extends keyof UserSettings>(key: K, value: UserSettings[K]) => {
    await onSave({ settings: { ...settings, [key]: value } })
  }

  const clearPersistedGroups = async () => {
    if (!confirm('确定清除所有持久化分组吗？此操作不可撤销。')) return
    await onSave({ tabGroupSnapshots: [] })
  }

  return (
    <div className="modal-overlay" onClick={onClose}>
      <div className="modal" onClick={(e) => e.stopPropagation()}>
        <h3>设置</h3>

        <div className="settings-section">
          <h4>Chrome 书签栏</h4>
          <div className="setting-row">
            <span>同步分组到 Chrome 书签栏文件夹</span>
            <input
              type="checkbox"
              checked={settings.pushToChromeBookmarkBar}
              onChange={(e) => void updateSetting('pushToChromeBookmarkBar', e.target.checked)}
            />
          </div>
          <p style={{ fontSize: 11, color: 'var(--text-secondary)', margin: '8px 0 0' }}>
            开启后，Pretty Mark 的分组会同步到 Chrome 原生书签栏对应文件夹；书签管理请在插件 Popup 或侧边栏中进行。
          </p>
        </div>

        <div className="settings-section">
          <h4>显示</h4>
          <div className="setting-row">
            <span>启动时有待保存分组时打开网页分组 Tab</span>
            <input
              type="checkbox"
              checked={settings.openRestoreTabOnStartup}
              onChange={(e) => void updateSetting('openRestoreTabOnStartup', e.target.checked)}
            />
          </div>
        </div>

        <div className="settings-section">
          <h4>网页分组</h4>
          <div className="setting-row">
            <span>关闭浏览器时提示未持久化分组</span>
            <input
              type="checkbox"
              checked={settings.promptOnBrowserClose}
              onChange={(e) => void updateSetting('promptOnBrowserClose', e.target.checked)}
            />
          </div>
          <div className="form-field">
            <label>默认恢复打开方式</label>
            <select
              value={settings.restoreWindowMode}
              onChange={(e) => void updateSetting('restoreWindowMode', e.target.value as RestoreWindowMode)}
            >
              <option value="same-window">全部在同一窗口</option>
              <option value="new-window-per-group">每组一个新窗口</option>
            </select>
          </div>
        </div>

        <div className="settings-section">
          <h4>Chrome 书签同步</h4>
          <div className="form-field">
            <label>同步模式</label>
            <select
              value={settings.chromeSyncMode}
              onChange={(e) => void updateSetting('chromeSyncMode', e.target.value as 'merge' | 'overwrite')}
            >
              <option value="merge">合并（保留 Pretty Mark 独有项）</option>
              <option value="overwrite">覆盖（以 Chrome 书签为准）</option>
            </select>
          </div>
        </div>

        <div className="settings-section">
          <h4>数据管理</h4>
          <button className="btn btn-danger btn-sm" type="button" onClick={() => void clearPersistedGroups()}>
            清除所有持久化分组
          </button>
        </div>

        <div className="modal-actions">
          <button className="btn btn-primary" type="button" onClick={onClose}>
            完成
          </button>
        </div>
      </div>
    </div>
  )
}
