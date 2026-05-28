import { useMemo, useState } from 'react'
import type { ActiveTabGroup, AppData, TabGroupColor, TabGroupSnapshot } from '../shared/types'
import { normalizeTabGroupName } from '../shared/tabGroupName'
import { sendMessage } from '../shared/messaging'
import { formatRelativeTime } from '../shared/messaging'
import { useActiveTabGroups } from '../shared/hooks/useAppData'
import { ColorDot } from './ColorDot'
import { ColorPicker } from './ColorPicker'
import { IconCheckCircle, IconMonitor, IconPin, IconPlus, IconRestore, IconTrash } from './Icons'
import { Tooltip, GROUP_TOOLTIPS } from './Tooltip'

interface TabGroupsTabProps {
  data: AppData
  onRefresh: () => void
}

interface UnifiedGroupRow {
  key: string
  snapshotId?: string
  chromeGroupId?: number
  name: string
  color: TabGroupColor
  pageCount: number
  isActive: boolean
  isPinned: boolean
  lastActiveAt?: number
}

function buildUnifiedGroups(active: ActiveTabGroup[], snapshots: TabGroupSnapshot[]): UnifiedGroupRow[] {
  const rows = new Map<string, UnifiedGroupRow>()

  const upsert = (
    name: string,
    patch: Partial<UnifiedGroupRow> & Pick<UnifiedGroupRow, 'name'>,
  ) => {
    const normName = normalizeTabGroupName(name)
    const existing = rows.get(normName)
    const merged: UnifiedGroupRow = existing
      ? {
          key: existing.snapshotId ?? existing.key,
          snapshotId: existing.snapshotId ?? patch.snapshotId,
          chromeGroupId: patch.isActive ? patch.chromeGroupId ?? existing.chromeGroupId : existing.chromeGroupId ?? patch.chromeGroupId,
          name: patch.name,
          color: patch.isActive ? patch.color ?? existing.color : existing.color ?? patch.color ?? 'grey',
          pageCount: patch.isActive ? patch.pageCount ?? existing.pageCount : existing.pageCount,
          isActive: existing.isActive || Boolean(patch.isActive),
          isPinned: existing.isPinned || Boolean(patch.isPinned),
          lastActiveAt: Math.max(existing.lastActiveAt ?? 0, patch.lastActiveAt ?? 0) || existing.lastActiveAt,
        }
      : {
          key: patch.snapshotId ?? (patch.chromeGroupId !== undefined ? `active-${patch.chromeGroupId}` : normName),
          snapshotId: patch.snapshotId,
          chromeGroupId: patch.chromeGroupId,
          name: patch.name,
          color: patch.color ?? 'grey',
          pageCount: patch.pageCount ?? 0,
          isActive: patch.isActive ?? false,
          isPinned: patch.isPinned ?? false,
          lastActiveAt: patch.lastActiveAt,
        }

    rows.set(normName, merged)
  }

  for (const snapshot of snapshots.filter((item) => item.pinned)) {
    upsert(snapshot.name, {
      name: snapshot.name,
      snapshotId: snapshot.id,
      chromeGroupId: snapshot.chromeGroupId,
      color: snapshot.color,
      pageCount: snapshot.urls.length,
      isPinned: true,
      lastActiveAt: snapshot.lastActiveAt,
    })
  }

  for (const group of active) {
    upsert(group.name, {
      name: group.name,
      snapshotId: group.snapshotId,
      chromeGroupId: group.chromeGroupId,
      color: group.color,
      pageCount: group.tabCount,
      isActive: true,
      isPinned: group.pinned,
      lastActiveAt: Date.now(),
    })
  }

  return Array.from(rows.values()).sort((a, b) => {
    if (a.isActive !== b.isActive) return a.isActive ? -1 : 1
    return (b.lastActiveAt ?? 0) - (a.lastActiveAt ?? 0)
  })
}

export function TabGroupsTab({ data, onRefresh }: TabGroupsTabProps) {
  const { groups, refresh } = useActiveTabGroups()
  const [showCreateModal, setShowCreateModal] = useState(false)
  const [form, setForm] = useState({ name: '', color: 'blue' as TabGroupColor })
  const [creating, setCreating] = useState(false)
  const [busyKey, setBusyKey] = useState<string | null>(null)

  const unifiedGroups = useMemo(
    () => buildUnifiedGroups(groups, data.tabGroupSnapshots),
    [groups, data.tabGroupSnapshots],
  )

  const createFromCurrentTabs = async () => {
    if (!form.name.trim()) return
    setCreating(true)
    try {
      const tabs = await chrome.tabs.query({ currentWindow: true })
      const validTabs = tabs.filter((t) => t.id !== undefined && t.url && !t.url.startsWith('chrome://'))
      if (validTabs.length === 0) {
        alert('当前窗口没有可用的标签页')
        return
      }
      await sendMessage({
        type: 'CREATE_GROUP_FROM_TABS',
        payload: {
          name: form.name.trim(),
          color: form.color,
          tabIds: validTabs.map((t) => t.id!),
        },
      })
      setShowCreateModal(false)
      await refresh()
      onRefresh()
    } finally {
      setCreating(false)
    }
  }

  const togglePin = async (row: UnifiedGroupRow) => {
    if (row.chromeGroupId === undefined) return
    setBusyKey(row.key)
    try {
      await sendMessage({
        type: 'TOGGLE_GROUP_PIN',
        payload: { chromeGroupId: row.chromeGroupId, pinned: !row.isPinned },
      })
      await refresh()
      onRefresh()
    } finally {
      setBusyKey(null)
    }
  }

  const restoreGroup = async (row: UnifiedGroupRow) => {
    if (!row.snapshotId) return
    setBusyKey(row.key)
    try {
      await sendMessage({
        type: 'RESTORE_GROUPS',
        payload: {
          snapshotIds: [row.snapshotId],
          windowMode: data.settings.restoreWindowMode,
        },
      })
      await refresh()
      onRefresh()
    } finally {
      setBusyKey(null)
    }
  }

  const deleteSnapshot = async (row: UnifiedGroupRow) => {
    if (!row.snapshotId) return
    if (!confirm('确定删除该持久化分组吗？')) return
    setBusyKey(row.key)
    try {
      await sendMessage({ type: 'DELETE_SNAPSHOT', payload: { snapshotId: row.snapshotId } })
      onRefresh()
    } finally {
      setBusyKey(null)
    }
  }

  return (
    <div>
      {unifiedGroups.length === 0 ? (
        <div className="empty-state" style={{ padding: '24px 16px' }}>
          <p>暂无网页分组</p>
          <p style={{ fontSize: 12, marginTop: 8 }}>可从当前标签页创建，或对分组开启持久化</p>
        </div>
      ) : (
        unifiedGroups.map((row) => {
          const busy = busyKey === row.key
          return (
            <div key={row.key} className="group-row">
              <ColorDot color={row.color} />
              <div className="group-row-main">
                <div className="group-row-title">{row.name}</div>
                <div className="group-row-meta">
                  {row.pageCount} 个页面
                  {row.lastActiveAt ? ` · ${formatRelativeTime(row.lastActiveAt)}` : ''}
                </div>
                <div className="group-row-badges">
                  {row.isActive && (
                    <Tooltip text={GROUP_TOOLTIPS.badgeActive}>
                      <span className="group-badge group-badge-active">
                        <IconMonitor size={12} />
                        当前窗口
                      </span>
                    </Tooltip>
                  )}
                  {row.isPinned && (
                    <Tooltip text={GROUP_TOOLTIPS.badgePinned}>
                      <span className="group-badge group-badge-pinned">
                        <IconCheckCircle size={12} />
                        已持久化
                      </span>
                    </Tooltip>
                  )}
                </div>
              </div>

              <div className="group-row-actions">
                {row.isActive && row.chromeGroupId !== undefined && (
                  <Tooltip text={row.isPinned ? GROUP_TOOLTIPS.unpin : GROUP_TOOLTIPS.pin}>
                    <button
                      className={`action-icon-btn ${row.isPinned ? 'is-active' : ''}`}
                      type="button"
                      aria-label={row.isPinned ? '取消持久化' : '持久化'}
                      disabled={busy}
                      onClick={() => void togglePin(row)}
                    >
                      <IconPin size={15} />
                    </button>
                  </Tooltip>
                )}

                {row.isPinned && row.snapshotId && (
                  <Tooltip text={GROUP_TOOLTIPS.restore}>
                    <button
                      className="action-icon-btn"
                      type="button"
                      aria-label="恢复分组"
                      disabled={busy}
                      onClick={() => void restoreGroup(row)}
                    >
                      <IconRestore size={15} />
                    </button>
                  </Tooltip>
                )}

                {row.isPinned && row.snapshotId && (
                  <Tooltip text={GROUP_TOOLTIPS.delete}>
                    <button
                      className="action-icon-btn action-icon-btn-danger"
                      type="button"
                      aria-label="删除持久化"
                      disabled={busy}
                      onClick={() => void deleteSnapshot(row)}
                    >
                      <IconTrash size={15} />
                    </button>
                  </Tooltip>
                )}
              </div>
            </div>
          )
        })
      )}

      <div style={{ marginTop: 12 }}>
        <Tooltip text={GROUP_TOOLTIPS.createGroup}>
          <button className="btn btn-primary btn-with-icon" type="button" onClick={() => setShowCreateModal(true)}>
            <IconPlus size={14} />
            从当前标签页创建分组
          </button>
        </Tooltip>
      </div>

      {showCreateModal && (
        <div className="modal-overlay" onClick={() => setShowCreateModal(false)}>
          <div className="modal" onClick={(e) => e.stopPropagation()}>
            <h3>从当前标签页创建分组</h3>
            <div className="form-field">
              <label>分组名称</label>
              <input
                value={form.name}
                onChange={(e) => setForm({ ...form, name: e.target.value })}
                placeholder="例如：项目 Alpha"
              />
            </div>
            <div className="form-field">
              <label>颜色</label>
              <ColorPicker value={form.color} onChange={(color) => setForm({ ...form, color })} />
            </div>
            <div className="modal-actions">
              <button className="btn" type="button" onClick={() => setShowCreateModal(false)}>
                取消
              </button>
              <button
                className="btn btn-primary"
                type="button"
                disabled={creating}
                onClick={() => void createFromCurrentTabs()}
              >
                {creating ? '创建中...' : '创建'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
