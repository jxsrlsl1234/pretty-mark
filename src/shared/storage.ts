import { pushGroupsToChromeBookmarkBar } from './chromeBookmarkBar'
import {
  DEFAULT_APP_DATA,
  type AppData,
  type Bookmark,
  type BookmarkExportBundle,
  type BookmarkGroup,
  type TabGroupColor,
  type UserSettings,
} from './types'

const STORAGE_KEY = 'prettyMarkData'

export async function getAppData(): Promise<AppData> {
  const result = await chrome.storage.local.get(STORAGE_KEY)
  const stored = result[STORAGE_KEY] as Partial<AppData> | undefined
  if (!stored) return { ...DEFAULT_APP_DATA }

  return {
    ...DEFAULT_APP_DATA,
    ...stored,
    settings: { ...DEFAULT_APP_DATA.settings, ...stored.settings },
  }
}

export async function saveAppData(partial: Partial<AppData>): Promise<AppData> {
  const current = await getAppData()
  const next: AppData = {
    ...current,
    ...partial,
    settings: partial.settings ? { ...current.settings, ...partial.settings } : current.settings,
  }
  await chrome.storage.local.set({ [STORAGE_KEY]: next })
  return next
}

export async function updateSettings(settings: Partial<UserSettings>): Promise<AppData> {
  return saveAppData({ settings: { ...(await getAppData()).settings, ...settings } })
}

export function generateId(): string {
  return crypto.randomUUID()
}

export function exportBookmarks(data: AppData): BookmarkExportBundle {
  return {
    version: '1.0',
    type: 'bookmarks-only',
    exportedAt: Date.now(),
    bookmarkGroups: data.bookmarkGroups,
    bookmarks: data.bookmarks,
  }
}

export async function importBookmarks(
  bundle: BookmarkExportBundle,
  mode: 'merge' | 'overwrite',
): Promise<AppData> {
  if (bundle.type !== 'bookmarks-only') {
    throw new Error('仅支持书签格式的导入文件')
  }

  if (mode === 'overwrite') {
    return saveAppData({
      bookmarkGroups: bundle.bookmarkGroups,
      bookmarks: bundle.bookmarks,
    })
  }

  const current = await getAppData()
  const groupIdMap = new Map<string, string>()
  const mergedGroups: BookmarkGroup[] = [...current.bookmarkGroups]
  const mergedBookmarks: Bookmark[] = [...current.bookmarks]

  for (const group of bundle.bookmarkGroups) {
    const existing = mergedGroups.find((g) => g.name === group.name && g.color === group.color)
    if (existing) {
      groupIdMap.set(group.id, existing.id)
    } else {
      const newId = generateId()
      groupIdMap.set(group.id, newId)
      mergedGroups.push({ ...group, id: newId, order: mergedGroups.length })
    }
  }

  for (const bookmark of bundle.bookmarks) {
    const targetGroupId = groupIdMap.get(bookmark.groupId)
    if (!targetGroupId) continue
    const exists = mergedBookmarks.some((b) => b.url === bookmark.url && b.groupId === targetGroupId)
    if (exists) continue
    mergedBookmarks.push({
      ...bookmark,
      id: generateId(),
      groupId: targetGroupId,
      order: mergedBookmarks.filter((b) => b.groupId === targetGroupId).length,
    })
  }

  return saveAppData({ bookmarkGroups: mergedGroups, bookmarks: mergedBookmarks })
}

const CHROME_COLOR_CYCLE: TabGroupColor[] = [
  'blue',
  'red',
  'green',
  'yellow',
  'purple',
  'pink',
  'cyan',
  'orange',
  'grey',
]

function mapChromeColor(index: number): TabGroupColor {
  return CHROME_COLOR_CYCLE[index % CHROME_COLOR_CYCLE.length]
}

const MOBILE_FOLDER_TITLES = new Set(['Mobile Bookmarks', '移动设备书签'])

const SYSTEM_FOLDER_TITLES = new Set([
  'Bookmarks Bar',
  'Other Bookmarks',
  'Mobile Bookmarks',
  '书签栏',
  '其他书签',
  '移动设备书签',
])

function isSystemFolder(title: string | undefined): boolean {
  return SYSTEM_FOLDER_TITLES.has(title ?? '')
}

function isMobileBookmarksFolder(title: string | undefined): boolean {
  return MOBILE_FOLDER_TITLES.has(title ?? '')
}

function folderDisplayName(title: string): string {
  if (title === 'Bookmarks Bar' || title === '书签栏') return '书签栏'
  if (title === 'Other Bookmarks' || title === '其他书签') return '其他书签'
  if (title === 'Mobile Bookmarks' || title === '移动设备书签') return '移动设备书签'
  return title
}

interface ParsedChromeBookmarks {
  groups: BookmarkGroup[]
  bookmarks: Bookmark[]
}

function parseChromeBookmarkTree(root: chrome.bookmarks.BookmarkTreeNode): ParsedChromeBookmarks {
  const groups: BookmarkGroup[] = []
  const bookmarks: Bookmark[] = []
  let groupOrder = 0

  const addFolderGroup = (
    folder: chrome.bookmarks.BookmarkTreeNode,
    name: string,
  ) => {
    const directLinks = (folder.children ?? []).filter((child) => Boolean(child.url))
    if (directLinks.length === 0) return

    const groupId = generateId()
    groups.push({
      id: groupId,
      name,
      color: mapChromeColor(groupOrder),
      hiddenInMenu: false,
      order: groupOrder,
      source: 'chrome',
      chromeNodeId: folder.id,
    })
    groupOrder += 1

    directLinks.forEach((node, index) => {
      bookmarks.push({
        id: generateId(),
        groupId,
        title: node.title || node.url!,
        url: node.url!,
        hiddenInMenu: false,
        order: index,
        createdAt: node.dateAdded ?? Date.now(),
        updatedAt: node.dateAdded ?? Date.now(),
        source: 'chrome',
        chromeNodeId: node.id,
      })
    })
  }

  const walkUserFolder = (folder: chrome.bookmarks.BookmarkTreeNode) => {
    addFolderGroup(folder, folder.title || '未命名文件夹')

    for (const child of folder.children ?? []) {
      if (!child.url && child.children) {
        walkUserFolder(child)
      }
    }
  }

  const walkSystemFolder = (folder: chrome.bookmarks.BookmarkTreeNode) => {
    addFolderGroup(folder, folderDisplayName(folder.title ?? ''))

    for (const child of folder.children ?? []) {
      if (!child.url && child.children) {
        walkUserFolder(child)
      }
    }
  }

  for (const topFolder of root.children ?? []) {
    if (!topFolder.children) continue
    if (isMobileBookmarksFolder(topFolder.title)) continue
    if (isSystemFolder(topFolder.title)) {
      walkSystemFolder(topFolder)
    } else {
      walkUserFolder(topFolder)
    }
  }

  return { groups, bookmarks }
}

function mergeChromeBookmarks(
  current: AppData,
  parsed: ParsedChromeBookmarks,
): { bookmarkGroups: BookmarkGroup[]; bookmarks: Bookmark[] } {
  const mergedGroups = [...current.bookmarkGroups]
  const mergedBookmarks = [...current.bookmarks]
  const groupIdMap = new Map<string, string>()

  for (const group of parsed.groups) {
    const existing = mergedGroups.find(
      (g) =>
        (group.chromeNodeId && g.chromeNodeId === group.chromeNodeId) ||
        (g.source === 'chrome' && g.name === group.name),
    )

    if (existing) {
      groupIdMap.set(group.id, existing.id)
      mergedGroups[mergedGroups.indexOf(existing)] = {
        ...existing,
        name: group.name,
        color: group.color,
        order: group.order,
        chromeNodeId: group.chromeNodeId,
        source: 'chrome',
      }
    } else {
      const newId = generateId()
      groupIdMap.set(group.id, newId)
      mergedGroups.push({ ...group, id: newId })
    }
  }

  for (const bookmark of parsed.bookmarks) {
    const targetGroupId = groupIdMap.get(bookmark.groupId)
    if (!targetGroupId) continue

    const existingIndex = mergedBookmarks.findIndex(
      (item) =>
        (bookmark.chromeNodeId && item.chromeNodeId === bookmark.chromeNodeId) ||
        (item.groupId === targetGroupId && item.url === bookmark.url),
    )

    if (existingIndex >= 0) {
      mergedBookmarks[existingIndex] = {
        ...mergedBookmarks[existingIndex],
        title: bookmark.title,
        url: bookmark.url,
        order: bookmark.order,
        groupId: targetGroupId,
        updatedAt: bookmark.updatedAt,
        source: 'chrome',
        chromeNodeId: bookmark.chromeNodeId,
      }
    } else {
      mergedBookmarks.push({
        ...bookmark,
        id: generateId(),
        groupId: targetGroupId,
      })
    }
  }

  return { bookmarkGroups: mergedGroups, bookmarks: mergedBookmarks }
}

export async function syncChromeBookmarks(mode: 'merge' | 'overwrite'): Promise<AppData> {
  const tree = await chrome.bookmarks.getTree()
  const root = tree[0]
  if (!root?.children) return getAppData()

  const parsed = parseChromeBookmarkTree(root)

  if (mode === 'overwrite') {
    const saved = await saveAppData({
      bookmarkGroups: parsed.groups,
      bookmarks: parsed.bookmarks,
    })
    return pushGroupsToChromeBookmarkBar(saved)
  }

  const current = await getAppData()
  const merged = mergeChromeBookmarks(current, parsed)
  const saved = await saveAppData(merged)
  return pushGroupsToChromeBookmarkBar(saved)
}

export function downloadJson(filename: string, data: unknown): void {
  const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' })
  const url = URL.createObjectURL(blob)
  const anchor = document.createElement('a')
  anchor.href = url
  anchor.download = filename
  anchor.click()
  URL.revokeObjectURL(url)
}
