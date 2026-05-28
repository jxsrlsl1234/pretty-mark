import {
  getAppData,
  saveAppData,
  generateId,
  syncChromeBookmarks,
} from '../shared/storage'
import { pushGroupsToChromeBookmarkBar } from '../shared/chromeBookmarkBar'
import {
  dedupeTabGroupSnapshotsByName,
  findPinnedSnapshotByName,
  normalizeTabGroupName,
} from '../shared/tabGroupName'
import type {
  ActiveTabGroup,
  AppData,
  MessageType,
  PendingPersistGroup,
  PendingPersistPrompt,
  RestoreWindowMode,
  TabGroupColor,
  TabGroupSnapshot,
  TabGroupUrl,
} from '../shared/types'

const PENDING_PROMPT_TTL = 24 * 60 * 60 * 1000
const groupSnapshotMap = new Map<number, string>()
const upsertLocks = new Map<number, Promise<TabGroupSnapshot>>()
const groupUpdateTimers = new Map<number, ReturnType<typeof setTimeout>>()

chrome.sidePanel.setPanelBehavior({ openPanelOnActionClick: true }).catch(() => {})

function rebuildGroupSnapshotMap(snapshots: TabGroupSnapshot[]) {
  groupSnapshotMap.clear()
  for (const snapshot of snapshots) {
    if (snapshot.chromeGroupId !== undefined) {
      groupSnapshotMap.set(snapshot.chromeGroupId, snapshot.id)
    }
  }
}

function dedupeTabGroupSnapshots(snapshots: TabGroupSnapshot[]): TabGroupSnapshot[] {
  const byKey = new Map<string, TabGroupSnapshot>()

  for (const snapshot of snapshots) {
    const key =
      snapshot.chromeGroupId !== undefined
        ? `chrome:${snapshot.chromeGroupId}`
        : `id:${snapshot.id}`
    const existing = byKey.get(key)
    if (!existing || snapshot.lastActiveAt >= existing.lastActiveAt) {
      byKey.set(key, snapshot)
    }
  }

  return dedupeTabGroupSnapshotsByName(Array.from(byKey.values()))
}

function findSnapshotForChromeGroup(
  snapshots: TabGroupSnapshot[],
  chromeGroupId: number,
  groupName?: string,
): TabGroupSnapshot | undefined {
  const mappedId = groupSnapshotMap.get(chromeGroupId)
  if (mappedId) {
    const mapped = snapshots.find((item) => item.id === mappedId)
    if (mapped) return mapped
  }

  const byChromeId = snapshots.find((item) => item.chromeGroupId === chromeGroupId)
  if (byChromeId) return byChromeId

  if (groupName) {
    return findPinnedSnapshotByName(snapshots, groupName)
  }

  return undefined
}

chrome.runtime.onInstalled.addListener(async () => {
  const data = await getAppData()
  rebuildGroupSnapshotMap(data.tabGroupSnapshots)
})

chrome.runtime.onStartup.addListener(async () => {
  const data = await getAppData()
  rebuildGroupSnapshotMap(data.tabGroupSnapshots)
})

async function getTabsInGroup(groupId: number): Promise<TabGroupUrl[]> {
  const tabs = await chrome.tabs.query({ groupId })
  return tabs
    .filter((tab) => tab.url && !tab.url.startsWith('chrome://'))
    .sort((a, b) => (a.index ?? 0) - (b.index ?? 0))
    .map((tab, index) => ({
      url: tab.url!,
      title: tab.title,
      order: index,
    }))
}

async function getActiveTabGroups(): Promise<ActiveTabGroup[]> {
  const data = await getAppData()
  const windows = await chrome.windows.getAll({ populate: true })
  const active: ActiveTabGroup[] = []

  for (const win of windows) {
    if (!win.tabs) continue
    const groupIds = new Set<number>()
    for (const tab of win.tabs) {
      if (tab.groupId !== undefined && tab.groupId >= 0) groupIds.add(tab.groupId)
    }

    for (const chromeGroupId of groupIds) {
      try {
        const group = await chrome.tabGroups.get(chromeGroupId)
        const urls = await getTabsInGroup(chromeGroupId)
        const groupName = group.title || '未命名分组'
        const snapshot =
          findSnapshotForChromeGroup(data.tabGroupSnapshots, chromeGroupId, groupName) ??
          (groupSnapshotMap.get(chromeGroupId)
            ? data.tabGroupSnapshots.find((s) => s.id === groupSnapshotMap.get(chromeGroupId))
            : undefined)

        active.push({
          chromeGroupId,
          name: groupName,
          color: (group.color as TabGroupColor) || 'grey',
          tabCount: urls.length,
          urls,
          snapshotId: snapshot?.id,
          pinned: snapshot?.pinned ?? false,
        })
      } catch {
        // group may have been closed
      }
    }
  }

  return active
}

async function upsertSnapshotFromGroup(
  chromeGroupId: number,
  pinned: boolean,
): Promise<TabGroupSnapshot> {
  const pending = upsertLocks.get(chromeGroupId)
  if (pending) return pending

  const task = (async () => {
    const data = await getAppData()
    const group = await chrome.tabGroups.get(chromeGroupId)
    const urls = await getTabsInGroup(chromeGroupId)
    const groupName = group.title || '未命名分组'
    const existing = findSnapshotForChromeGroup(data.tabGroupSnapshots, chromeGroupId, groupName)

    const snapshot: TabGroupSnapshot = {
      id: existing?.id ?? generateId(),
      name: groupName,
      color: (group.color as TabGroupColor) || 'grey',
      pinned,
      urls,
      lastActiveAt: Date.now(),
      chromeGroupId,
    }

    const others = data.tabGroupSnapshots.filter((item) => {
      if (item.id === snapshot.id) return false
      if (item.chromeGroupId === chromeGroupId) return false
      if (pinned && normalizeTabGroupName(item.name) === normalizeTabGroupName(groupName)) return false
      return true
    })
    const nextSnapshots = pinned ? [...others, snapshot] : others.filter((item) => item.id !== snapshot.id)
    const deduped = dedupeTabGroupSnapshots(nextSnapshots)

    groupSnapshotMap.set(chromeGroupId, snapshot.id)
    await saveAppData({ tabGroupSnapshots: deduped })
    return snapshot
  })().finally(() => {
    upsertLocks.delete(chromeGroupId)
  })

  upsertLocks.set(chromeGroupId, task)
  return task
}

async function createGroupFromTabs(name: string, color: TabGroupColor, tabIds: number[]) {
  if (tabIds.length === 0) throw new Error('请至少选择一个标签页')
  const groupId = await chrome.tabs.group({ tabIds: tabIds as [number, ...number[]] })
  await chrome.tabGroups.update(groupId, { title: name, color })
  await upsertSnapshotFromGroup(groupId, false)
  return groupId
}

async function restoreGroups(snapshotIds: string[], windowMode: RestoreWindowMode) {
  const data = await getAppData()
  const snapshots = data.tabGroupSnapshots.filter((s) => snapshotIds.includes(s.id) && s.pinned)
  if (snapshots.length === 0) return

  if (windowMode === 'same-window') {
    const win = await chrome.windows.getLastFocused({ populate: false })
    const windowId = win?.id
    let tabIndex = 0
    for (const snapshot of snapshots) {
      const tabIds: number[] = []
      for (const item of snapshot.urls.sort((a, b) => a.order - b.order)) {
        const tab = await chrome.tabs.create({
          url: item.url,
          windowId,
          active: tabIndex === 0,
          index: tabIndex++,
        })
        if (tab.id !== undefined) tabIds.push(tab.id)
      }
      if (tabIds.length > 0) {
        const groupId = await chrome.tabs.group({
          tabIds: tabIds as [number, ...number[]],
          createProperties: { windowId },
        })
        await chrome.tabGroups.update(groupId, {
          title: snapshot.name,
          color: snapshot.color,
        })
        groupSnapshotMap.set(groupId, snapshot.id)
      }
    }
  } else {
    for (const snapshot of snapshots) {
      const tabIds: number[] = []
      for (const item of snapshot.urls.sort((a, b) => a.order - b.order)) {
        const tab = await chrome.tabs.create({ url: item.url, active: tabIds.length === 0 })
        if (tab.id !== undefined) tabIds.push(tab.id)
      }
      if (tabIds.length > 0) {
        const groupId = await chrome.tabs.group({ tabIds: tabIds as [number, ...number[]] })
        await chrome.tabGroups.update(groupId, {
          title: snapshot.name,
          color: snapshot.color,
        })
        groupSnapshotMap.set(groupId, snapshot.id)
      }
    }
  }
}

async function collectUnpinnedGroups(): Promise<PendingPersistGroup[]> {
  const active = await getActiveTabGroups()
  return active
    .filter((g) => !g.pinned && g.urls.length > 0)
    .map((g) => ({
      tempId: g.snapshotId ?? `chrome-${g.chromeGroupId}`,
      name: g.name,
      color: g.color,
      urls: g.urls,
      chromeGroupId: g.chromeGroupId,
    }))
}

async function savePendingPrompt(): Promise<void> {
  const data = await getAppData()
  if (!data.settings.promptOnBrowserClose) return

  const groups = await collectUnpinnedGroups()
  if (groups.length === 0) return

  const prompt: PendingPersistPrompt = {
    sessionId: generateId(),
    groups,
    createdAt: Date.now(),
    dismissed: false,
  }
  await saveAppData({ pendingPersistPrompt: prompt })
}

async function persistPendingGroups(tempIds: string[]): Promise<void> {
  const data = await getAppData()
  const prompt = data.pendingPersistPrompt
  if (!prompt) return

  const selected = prompt.groups.filter((g) => tempIds.includes(g.tempId))
  let snapshots = [...data.tabGroupSnapshots]

  for (const group of selected) {
    const existing =
      group.chromeGroupId !== undefined
        ? findSnapshotForChromeGroup(snapshots, group.chromeGroupId, group.name)
        : findPinnedSnapshotByName(snapshots, group.name)

    const snapshot: TabGroupSnapshot = {
      id: existing?.id ?? generateId(),
      name: group.name,
      color: group.color,
      pinned: true,
      urls: group.urls,
      lastActiveAt: Date.now(),
      chromeGroupId: group.chromeGroupId,
    }

    snapshots = snapshots.filter((item) => {
      if (item.id === snapshot.id) return false
      if (group.chromeGroupId !== undefined && item.chromeGroupId === group.chromeGroupId) return false
      if (normalizeTabGroupName(item.name) === normalizeTabGroupName(group.name)) return false
      return true
    })
    snapshots.push(snapshot)

    if (group.chromeGroupId !== undefined) {
      groupSnapshotMap.set(group.chromeGroupId, snapshot.id)
    }
  }

  await saveAppData({
    tabGroupSnapshots: dedupeTabGroupSnapshots(snapshots),
    pendingPersistPrompt: null,
  })
}

function isPendingPromptValid(prompt: PendingPersistPrompt | null): PendingPersistPrompt | null {
  if (!prompt || prompt.dismissed) return null
  if (Date.now() - prompt.createdAt > PENDING_PROMPT_TTL) return null
  return prompt
}

async function handleGetAppData(): Promise<AppData> {
  const data = await getAppData()
  const deduped = dedupeTabGroupSnapshots(data.tabGroupSnapshots)
  rebuildGroupSnapshotMap(deduped)

  if (deduped.length !== data.tabGroupSnapshots.length) {
    await saveAppData({ tabGroupSnapshots: deduped })
  }

  return {
    ...data,
    tabGroupSnapshots: deduped,
    pendingPersistPrompt: isPendingPromptValid(data.pendingPersistPrompt),
  }
}

chrome.windows.onRemoved.addListener(async () => {
  const windows = await chrome.windows.getAll()
  if (windows.length === 0) await savePendingPrompt()
})

chrome.runtime.onSuspend.addListener(() => {
  void savePendingPrompt()
})

chrome.tabGroups.onUpdated.addListener((group) => {
  const existingTimer = groupUpdateTimers.get(group.id)
  if (existingTimer) clearTimeout(existingTimer)

  groupUpdateTimers.set(
    group.id,
    setTimeout(() => {
      groupUpdateTimers.delete(group.id)
      void (async () => {
        const data = await getAppData()
        const snapshot = findSnapshotForChromeGroup(
          data.tabGroupSnapshots,
          group.id,
          group.title || '未命名分组',
        )
        if (!snapshot?.pinned) return
        groupSnapshotMap.set(group.id, snapshot.id)
        await upsertSnapshotFromGroup(group.id, true)
      })()
    }, 400),
  )
})

chrome.runtime.onMessage.addListener((message: MessageType, _sender, sendResponse) => {
  const handle = async () => {
    switch (message.type) {
      case 'GET_APP_DATA':
        return handleGetAppData()
      case 'SAVE_APP_DATA': {
        const saved = await saveAppData(message.payload)
        const shouldPush =
          message.payload.bookmarkGroups !== undefined || message.payload.bookmarks !== undefined
        if (shouldPush && saved.settings.pushToChromeBookmarkBar) {
          return pushGroupsToChromeBookmarkBar(saved)
        }
        return saved
      }
      case 'GET_ACTIVE_TAB_GROUPS':
        return getActiveTabGroups()
      case 'CREATE_GROUP_FROM_TABS': {
        const { name, color, tabIds } = message.payload
        return createGroupFromTabs(name, color, tabIds)
      }
      case 'TOGGLE_GROUP_PIN': {
        const { chromeGroupId, pinned } = message.payload
        return upsertSnapshotFromGroup(chromeGroupId, pinned)
      }
      case 'SYNC_CHROME_BOOKMARKS':
        return syncChromeBookmarks(message.payload.mode)
      case 'RESTORE_GROUPS': {
        const data = await getAppData()
        const mode = message.payload.windowMode ?? data.settings.restoreWindowMode
        await restoreGroups(message.payload.snapshotIds, mode)
        return { ok: true }
      }
      case 'PERSIST_PENDING_GROUPS':
        await persistPendingGroups(message.payload.tempIds)
        return { ok: true }
      case 'DISMISS_PENDING_PROMPT': {
        const current = await getAppData()
        if (!current.pendingPersistPrompt) return current
        return saveAppData({
          pendingPersistPrompt: { ...current.pendingPersistPrompt, dismissed: true },
        })
      }
      case 'DELETE_SNAPSHOT': {
        const data = await getAppData()
        const next = data.tabGroupSnapshots.filter((s) => s.id !== message.payload.snapshotId)
        rebuildGroupSnapshotMap(next)
        return saveAppData({ tabGroupSnapshots: next })
      }
      case 'OPEN_URL': {
        await chrome.tabs.create({ url: message.payload.url, active: message.payload.active ?? true })
        return { ok: true }
      }
      default:
        return { error: 'unknown message' }
    }
  }

  handle()
    .then(sendResponse)
    .catch((err: Error) => sendResponse({ error: err.message }))
  return true
})

export {}
