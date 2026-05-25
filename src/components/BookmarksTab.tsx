import { Fragment, useMemo, useRef, useState } from 'react'
import type { AppData, Bookmark, BookmarkGroup, TabGroupColor } from '../shared/types'
import { groupBookmarksBySite } from '../shared/bookmarkSite'
import { generateId, exportBookmarks, importBookmarks, downloadJson } from '../shared/storage'
import { sendMessage } from '../shared/messaging'
import { ColorDot } from './ColorDot'
import { ColorPicker } from './ColorPicker'
import { IconChevron, IconEdit, IconEyeOff, IconGrip, IconPlus, IconTrash } from './Icons'
import { Tooltip, BOOKMARK_TOOLTIPS } from './Tooltip'

interface BookmarksTabProps {
  data: AppData
  onSave: (partial: Partial<AppData>) => Promise<AppData>
}

function siteCollapseKey(groupId: string, siteKey: string) {
  return `${groupId}:${siteKey}`
}

/** 未记录展开状态时，分组默认折叠；同域网站块默认展开 */
const DEFAULT_GROUP_COLLAPSED = true
const DEFAULT_SITE_COLLAPSED = false

type GroupSortDrag = {
  groupId: string
  dropIndex: number
  ghostTop: number
  ghostLeft: number
  ghostWidth: number
  pointerOffsetY: number
}

function resolveGroupDropIndex(listEl: HTMLElement, clientY: number): number {
  let slotIndex = 0
  for (const child of Array.from(listEl.children) as HTMLElement[]) {
    if (!child.classList.contains('bm-group') && !child.classList.contains('bm-drop-slot')) continue
    const rect = child.getBoundingClientRect()
    if (clientY < rect.top + rect.height / 2) return slotIndex
    slotIndex++
  }
  return slotIndex
}

export function BookmarksTab({ data, onSave }: BookmarksTabProps) {
  const [query, setQuery] = useState('')
  const [collapsedGroups, setCollapsedGroups] = useState<Record<string, boolean>>({})
  const [collapsedSites, setCollapsedSites] = useState<Record<string, boolean>>({})
  const [showGroupModal, setShowGroupModal] = useState(false)
  const [showBookmarkModal, setShowBookmarkModal] = useState(false)
  const [editingGroup, setEditingGroup] = useState<BookmarkGroup | null>(null)
  const [editingBookmark, setEditingBookmark] = useState<Bookmark | null>(null)
  const [groupForm, setGroupForm] = useState({ name: '', color: 'blue' as TabGroupColor })
  const [bookmarkForm, setBookmarkForm] = useState({
    title: '',
    url: '',
    groupId: '',
    note: '',
  })
  const [showHidden, setShowHidden] = useState(false)
  const [groupSortDrag, setGroupSortDrag] = useState<GroupSortDrag | null>(null)
  const listRef = useRef<HTMLDivElement>(null)
  const fileInputRef = useRef<HTMLInputElement>(null)

  const hiddenGroups = useMemo(
    () => data.bookmarkGroups.filter((g) => g.hiddenInMenu).sort((a, b) => a.order - b.order),
    [data.bookmarkGroups],
  )

  const visibleGroups = useMemo(() => {
    return data.bookmarkGroups
      .filter((g) => !g.hiddenInMenu)
      .sort((a, b) => a.order - b.order)
  }, [data.bookmarkGroups])

  const sortableGroups = useMemo(() => {
    if (!groupSortDrag) return visibleGroups
    return visibleGroups.filter((group) => group.id !== groupSortDrag.groupId)
  }, [visibleGroups, groupSortDrag])

  const draggedGroup = useMemo(() => {
    if (!groupSortDrag) return null
    return visibleGroups.find((group) => group.id === groupSortDrag.groupId) ?? null
  }, [visibleGroups, groupSortDrag])

  const filteredBookmarks = useMemo(() => {
    const q = query.trim().toLowerCase()
    if (!q) return data.bookmarks
    return data.bookmarks.filter(
      (b) => b.title.toLowerCase().includes(q) || b.url.toLowerCase().includes(q),
    )
  }, [data.bookmarks, query])

  const openCreateGroup = () => {
    setEditingGroup(null)
    setGroupForm({ name: '', color: 'blue' })
    setShowGroupModal(true)
  }

  const openEditGroup = (group: BookmarkGroup) => {
    setEditingGroup(group)
    setGroupForm({ name: group.name, color: group.color })
    setShowGroupModal(true)
  }

  const saveGroup = async () => {
    if (!groupForm.name.trim()) return
    if (editingGroup) {
      await onSave({
        bookmarkGroups: data.bookmarkGroups.map((g) =>
          g.id === editingGroup.id ? { ...g, name: groupForm.name.trim(), color: groupForm.color } : g,
        ),
      })
    } else {
      const group: BookmarkGroup = {
        id: generateId(),
        name: groupForm.name.trim(),
        color: groupForm.color,
        hiddenInMenu: false,
        order: data.bookmarkGroups.length,
        source: 'local',
      }
      await onSave({ bookmarkGroups: [...data.bookmarkGroups, group] })
    }
    setShowGroupModal(false)
  }

  const toggleGroupHidden = async (group: BookmarkGroup) => {
    await onSave({
      bookmarkGroups: data.bookmarkGroups.map((g) =>
        g.id === group.id ? { ...g, hiddenInMenu: !g.hiddenInMenu } : g,
      ),
    })
  }

  const deleteGroup = async (groupId: string) => {
    if (!confirm('确定删除该分组及其所有书签吗？')) return
    await onSave({
      bookmarkGroups: data.bookmarkGroups.filter((g) => g.id !== groupId),
      bookmarks: data.bookmarks.filter((b) => b.groupId !== groupId),
    })
  }

  const commitGroupOrder = async (activeId: string, dropIndex: number) => {
    const ids = visibleGroups.map((group) => group.id)
    const fromIndex = ids.indexOf(activeId)
    if (fromIndex < 0) return

    const nextIds = ids.filter((id) => id !== activeId)
    const toIndex = Math.min(Math.max(dropIndex, 0), nextIds.length)
    nextIds.splice(toIndex, 0, activeId)
    if (nextIds.every((id, index) => id === ids[index])) return

    const orderById = new Map(nextIds.map((id, index) => [id, index]))
    const hiddenGroupsSorted = data.bookmarkGroups
      .filter((group) => group.hiddenInMenu)
      .sort((a, b) => a.order - b.order)
    const hiddenOffset = nextIds.length

    await onSave({
      bookmarkGroups: data.bookmarkGroups.map((group) => {
        if (orderById.has(group.id)) {
          return { ...group, order: orderById.get(group.id)! }
        }
        if (group.hiddenInMenu) {
          const hiddenIndex = hiddenGroupsSorted.findIndex((item) => item.id === group.id)
          return { ...group, order: hiddenOffset + hiddenIndex }
        }
        return group
      }),
    })
  }

  const startGroupSortDrag = (group: BookmarkGroup, event: React.PointerEvent<HTMLSpanElement>) => {
    if (event.button !== 0) return
    event.preventDefault()
    event.stopPropagation()

    const groupEl = event.currentTarget.closest('.bm-group') as HTMLElement | null
    const listEl = listRef.current
    if (!groupEl || !listEl) return

    const groupRect = groupEl.getBoundingClientRect()
    const listRect = listEl.getBoundingClientRect()
    const fromIndex = visibleGroups.findIndex((item) => item.id === group.id)
    if (fromIndex < 0) return

    const draggedId = group.id
    document.body.classList.add('bm-sorting-active')

    setGroupSortDrag({
      groupId: draggedId,
      dropIndex: fromIndex,
      ghostTop: groupRect.top,
      ghostLeft: listRect.left,
      ghostWidth: listRect.width,
      pointerOffsetY: event.clientY - groupRect.top,
    })

    const onMove = (ev: PointerEvent) => {
      setGroupSortDrag((prev) => {
        if (!prev || prev.groupId !== draggedId) return prev
        const dropIndex = resolveGroupDropIndex(listEl, ev.clientY)
        return {
          ...prev,
          dropIndex,
          ghostTop: ev.clientY - prev.pointerOffsetY,
        }
      })
    }

    const onUp = () => {
      document.removeEventListener('pointermove', onMove)
      document.removeEventListener('pointerup', onUp)
      document.body.classList.remove('bm-sorting-active')

      setGroupSortDrag((prev) => {
        if (prev) void commitGroupOrder(prev.groupId, prev.dropIndex)
        return null
      })
    }

    document.addEventListener('pointermove', onMove)
    document.addEventListener('pointerup', onUp)
  }

  const openCreateBookmark = (groupId?: string) => {
    setEditingBookmark(null)
    setBookmarkForm({
      title: '',
      url: '',
      groupId: groupId ?? visibleGroups[0]?.id ?? '',
      note: '',
    })
    setShowBookmarkModal(true)
  }

  const openEditBookmark = (bookmark: Bookmark) => {
    setEditingBookmark(bookmark)
    setBookmarkForm({
      title: bookmark.title,
      url: bookmark.url,
      groupId: bookmark.groupId,
      note: bookmark.note ?? '',
    })
    setShowBookmarkModal(true)
  }

  const saveBookmark = async () => {
    if (!bookmarkForm.title.trim() || !bookmarkForm.url.trim() || !bookmarkForm.groupId) return
    const now = Date.now()
    if (editingBookmark) {
      await onSave({
        bookmarks: data.bookmarks.map((b) =>
          b.id === editingBookmark.id
            ? {
                ...b,
                title: bookmarkForm.title.trim(),
                url: bookmarkForm.url.trim(),
                groupId: bookmarkForm.groupId,
                note: bookmarkForm.note.trim() || undefined,
                updatedAt: now,
              }
            : b,
        ),
      })
    } else {
      const bookmark: Bookmark = {
        id: generateId(),
        groupId: bookmarkForm.groupId,
        title: bookmarkForm.title.trim(),
        url: bookmarkForm.url.trim(),
        note: bookmarkForm.note.trim() || undefined,
        hiddenInMenu: false,
        order: data.bookmarks.filter((b) => b.groupId === bookmarkForm.groupId).length,
        createdAt: now,
        updatedAt: now,
        source: 'local',
      }
      await onSave({ bookmarks: [...data.bookmarks, bookmark] })
    }
    setShowBookmarkModal(false)
  }

  const deleteBookmark = async (id: string) => {
    await onSave({ bookmarks: data.bookmarks.filter((b) => b.id !== id) })
  }

  const handleSyncChrome = async () => {
    await sendMessage({ type: 'SYNC_CHROME_BOOKMARKS', payload: { mode: data.settings.chromeSyncMode } })
    window.location.reload()
  }

  const handleExport = () => {
    downloadJson(`pretty-mark-bookmarks-${Date.now()}.json`, exportBookmarks(data))
  }

  const handleImportFile = async (file: File) => {
    const text = await file.text()
    const bundle = JSON.parse(text)
    await importBookmarks(bundle, data.settings.chromeSyncMode)
    window.location.reload()
  }

  const renderBookmarkRow = (
    bookmark: Bookmark,
    faviconUrl: string,
    nested = false,
    showUrl = false,
  ) => (
    <div key={bookmark.id} className={`bm-link-row${nested ? ' is-nested' : ''}`}>
      {!nested && <img className="bm-favicon" src={faviconUrl} alt="" loading="lazy" />}
      <Tooltip text={`${BOOKMARK_TOOLTIPS.openBookmark}：${bookmark.url}`}>
        <button
          className={`bm-link-btn${showUrl ? ' has-url' : ''}`}
          type="button"
          onClick={() => void sendMessage({ type: 'OPEN_URL', payload: { url: bookmark.url } })}
        >
          <span className="bm-link-title">{bookmark.title}</span>
          {showUrl && <span className="bm-link-url">{bookmark.url}</span>}
        </button>
      </Tooltip>
      <div className="bm-link-actions">
        <Tooltip text={BOOKMARK_TOOLTIPS.editBookmark}>
          <button className="action-icon-btn" type="button" onClick={() => openEditBookmark(bookmark)}>
            <IconEdit size={14} />
          </button>
        </Tooltip>
        <Tooltip text={BOOKMARK_TOOLTIPS.deleteBookmark}>
          <button className="action-icon-btn action-icon-btn-danger" type="button" onClick={() => void deleteBookmark(bookmark.id)}>
            <IconTrash size={14} />
          </button>
        </Tooltip>
      </div>
    </div>
  )

  return (
    <div className="bm-tab">
      <input
        className="search-input search-input-compact"
        placeholder="搜索书签标题或 URL..."
        value={query}
        onChange={(e) => setQuery(e.target.value)}
      />

      <div className="bm-toolbar">
        <Tooltip text={BOOKMARK_TOOLTIPS.syncChrome}>
          <button className="btn btn-sm" type="button" onClick={() => void handleSyncChrome()}>
            同步
          </button>
        </Tooltip>
        <Tooltip text={BOOKMARK_TOOLTIPS.export}>
          <button className="btn btn-sm" type="button" onClick={handleExport}>
            导出
          </button>
        </Tooltip>
        <Tooltip text={BOOKMARK_TOOLTIPS.import}>
          <button className="btn btn-sm" type="button" onClick={() => fileInputRef.current?.click()}>
            导入
          </button>
        </Tooltip>
        <input
          ref={fileInputRef}
          className="hidden-file"
          type="file"
          accept="application/json,.json"
          onChange={(e) => {
            const file = e.target.files?.[0]
            if (file) void handleImportFile(file)
          }}
        />
      </div>

      {visibleGroups.length === 0 ? (
        <div className="empty-state">
          <p>还没有书签分组</p>
          <button className="btn btn-primary btn-sm" type="button" onClick={openCreateGroup}>
            新建分组
          </button>
        </div>
      ) : (
        <div ref={listRef} className={`bm-group-list${groupSortDrag ? ' is-sorting' : ''}`}>
          {sortableGroups.map((group, index) => {
            const bookmarks = filteredBookmarks
              .filter((b) => b.groupId === group.id && !b.hiddenInMenu)
              .sort((a, b) => a.order - b.order)
            const siteGroups = groupBookmarksBySite(bookmarks)
            const groupCollapsed = collapsedGroups[group.id] ?? DEFAULT_GROUP_COLLAPSED

            return (
              <Fragment key={group.id}>
                {groupSortDrag?.dropIndex === index && (
                  <div className="bm-drop-slot is-active" aria-hidden />
                )}
                <div className="bm-group" data-group-id={group.id}>
                  <div className="bm-group-head">
                    <Tooltip text={BOOKMARK_TOOLTIPS.reorderGroup}>
                      <span
                        className="bm-drag-handle"
                        onPointerDown={(event) => startGroupSortDrag(group, event)}
                      >
                        <IconGrip size={12} />
                      </span>
                    </Tooltip>
                    <button
                      className="bm-group-toggle"
                      type="button"
                      onClick={() => setCollapsedGroups((c) => ({ ...c, [group.id]: !groupCollapsed }))}
                    >
                      <IconChevron size={14} expanded={!groupCollapsed} />
                    </button>
                    <ColorDot color={group.color} />
                    <button
                      className="bm-group-name"
                      type="button"
                      onClick={() => setCollapsedGroups((c) => ({ ...c, [group.id]: !groupCollapsed }))}
                    >
                      {group.name}
                      <span className="bm-count">{bookmarks.length}</span>
                    </button>
                    <div className="bm-group-actions">
                      <Tooltip text={BOOKMARK_TOOLTIPS.addBookmark}>
                        <button className="action-icon-btn" type="button" onClick={() => openCreateBookmark(group.id)}>
                          <IconPlus size={14} />
                        </button>
                      </Tooltip>
                      <Tooltip text={BOOKMARK_TOOLTIPS.hideGroup}>
                        <button className="action-icon-btn" type="button" onClick={() => void toggleGroupHidden(group)}>
                          <IconEyeOff size={14} />
                        </button>
                      </Tooltip>
                      <Tooltip text={BOOKMARK_TOOLTIPS.editGroup}>
                        <button className="action-icon-btn" type="button" onClick={() => openEditGroup(group)}>
                          <IconEdit size={14} />
                        </button>
                      </Tooltip>
                      <Tooltip text={BOOKMARK_TOOLTIPS.deleteGroup}>
                        <button
                          className="action-icon-btn action-icon-btn-danger"
                          type="button"
                          onClick={() => void deleteGroup(group.id)}
                        >
                          <IconTrash size={14} />
                        </button>
                      </Tooltip>
                    </div>
                  </div>

                  {!groupCollapsed && (
                    <div className="bm-group-body">
                      {bookmarks.length === 0 ? (
                        <div className="bm-empty-inline">暂无书签</div>
                      ) : (
                        siteGroups.map((siteGroup) => {
                          const siteKey = siteCollapseKey(group.id, siteGroup.siteKey)
                          const siteCollapsed = collapsedSites[siteKey] ?? DEFAULT_SITE_COLLAPSED
                          const multi = siteGroup.bookmarks.length > 1

                          if (!multi) {
                            return renderBookmarkRow(siteGroup.bookmarks[0], siteGroup.faviconUrl, false)
                          }

                          return (
                            <div key={siteKey} className="bm-site-block">
                              <div className="bm-site-head">
                                <button
                                  className="bm-site-toggle"
                                  type="button"
                                  onClick={() => setCollapsedSites((c) => ({ ...c, [siteKey]: !siteCollapsed }))}
                                >
                                  <IconChevron size={12} expanded={!siteCollapsed} />
                                </button>
                                <img className="bm-favicon" src={siteGroup.faviconUrl} alt="" loading="lazy" />
                                <button
                                  className="bm-site-label"
                                  type="button"
                                  onClick={() => setCollapsedSites((c) => ({ ...c, [siteKey]: !siteCollapsed }))}
                                >
                                  {siteGroup.siteLabel}
                                  <span className="bm-count">{siteGroup.bookmarks.length}</span>
                                </button>
                              </div>
                              {!siteCollapsed &&
                                siteGroup.bookmarks.map((bookmark) =>
                                  renderBookmarkRow(bookmark, siteGroup.faviconUrl, true, true),
                                )}
                            </div>
                          )
                        })
                      )}
                    </div>
                  )}
                </div>
              </Fragment>
            )
          })}
          {groupSortDrag?.dropIndex === sortableGroups.length && (
            <div className="bm-drop-slot is-active" aria-hidden />
          )}
        </div>
      )}

      {groupSortDrag && draggedGroup && (
        <div
          className="bm-drag-ghost"
          style={{
            top: groupSortDrag.ghostTop,
            left: groupSortDrag.ghostLeft,
            width: groupSortDrag.ghostWidth,
          }}
        >
          <div className="bm-group-head">
            <span className="bm-drag-handle is-ghost">
              <IconGrip size={12} />
            </span>
            <ColorDot color={draggedGroup.color} />
            <span className="bm-group-name is-ghost">
              {draggedGroup.name}
              <span className="bm-count">
                {filteredBookmarks.filter((b) => b.groupId === draggedGroup.id && !b.hiddenInMenu).length}
              </span>
            </span>
          </div>
        </div>
      )}

      {hiddenGroups.length > 0 && (
        <div className="bm-hidden-section">
          <button className="btn btn-sm" type="button" onClick={() => setShowHidden((v) => !v)}>
            {showHidden ? '收起已隐藏分组' : `已隐藏分组 (${hiddenGroups.length})`}
          </button>
          {showHidden &&
            hiddenGroups.map((group) => (
              <div key={group.id} className="bm-hidden-row">
                <ColorDot color={group.color} />
                <span className="bm-hidden-name">{group.name}</span>
                <Tooltip text={BOOKMARK_TOOLTIPS.unhideGroup}>
                  <button className="btn btn-sm" type="button" onClick={() => void toggleGroupHidden(group)}>
                    取消隐藏
                  </button>
                </Tooltip>
              </div>
            ))}
        </div>
      )}

      <div className="bm-footer">
        <Tooltip text={BOOKMARK_TOOLTIPS.addBookmark}>
          <button className="btn btn-primary btn-sm btn-with-icon" type="button" onClick={() => openCreateBookmark()}>
            <IconPlus size={13} />
            添加书签
          </button>
        </Tooltip>
        <button className="btn btn-sm" type="button" onClick={openCreateGroup}>
          新建分组
        </button>
      </div>

      {showGroupModal && (
        <div className="modal-overlay" onClick={() => setShowGroupModal(false)}>
          <div className="modal" onClick={(e) => e.stopPropagation()}>
            <h3>{editingGroup ? '编辑分组' : '新建分组'}</h3>
            <div className="form-field">
              <label>分组名称</label>
              <input
                value={groupForm.name}
                onChange={(e) => setGroupForm({ ...groupForm, name: e.target.value })}
                placeholder="例如：工作文档"
              />
            </div>
            <div className="form-field">
              <label>颜色</label>
              <ColorPicker value={groupForm.color} onChange={(color) => setGroupForm({ ...groupForm, color })} />
            </div>
            <div className="modal-actions">
              <button className="btn" type="button" onClick={() => setShowGroupModal(false)}>
                取消
              </button>
              <button className="btn btn-primary" type="button" onClick={() => void saveGroup()}>
                保存
              </button>
            </div>
          </div>
        </div>
      )}

      {showBookmarkModal && (
        <div className="modal-overlay" onClick={() => setShowBookmarkModal(false)}>
          <div className="modal" onClick={(e) => e.stopPropagation()}>
            <h3>{editingBookmark ? '编辑书签' : '添加书签'}</h3>
            <div className="form-field">
              <label>标题</label>
              <input
                value={bookmarkForm.title}
                onChange={(e) => setBookmarkForm({ ...bookmarkForm, title: e.target.value })}
              />
            </div>
            <div className="form-field">
              <label>URL</label>
              <input
                value={bookmarkForm.url}
                onChange={(e) => setBookmarkForm({ ...bookmarkForm, url: e.target.value })}
                placeholder="https://"
              />
            </div>
            <div className="form-field">
              <label>分组</label>
              <select
                value={bookmarkForm.groupId}
                onChange={(e) => setBookmarkForm({ ...bookmarkForm, groupId: e.target.value })}
              >
                {data.bookmarkGroups.map((g) => (
                  <option key={g.id} value={g.id}>
                    {g.name}
                  </option>
                ))}
              </select>
            </div>
            <div className="form-field">
              <label>备注</label>
              <textarea
                rows={2}
                value={bookmarkForm.note}
                onChange={(e) => setBookmarkForm({ ...bookmarkForm, note: e.target.value })}
              />
            </div>
            <div className="modal-actions">
              <button className="btn" type="button" onClick={() => setShowBookmarkModal(false)}>
                取消
              </button>
              <button className="btn btn-primary" type="button" onClick={() => void saveBookmark()}>
                保存
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
