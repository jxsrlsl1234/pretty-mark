export type TabGroupColor =
  | 'grey'
  | 'blue'
  | 'red'
  | 'yellow'
  | 'green'
  | 'pink'
  | 'purple'
  | 'cyan'
  | 'orange'

export const TAB_GROUP_COLORS: TabGroupColor[] = [
  'grey',
  'blue',
  'red',
  'yellow',
  'green',
  'pink',
  'purple',
  'cyan',
  'orange',
]

export const COLOR_LABELS: Record<TabGroupColor, string> = {
  grey: '灰色',
  blue: '蓝色',
  red: '红色',
  yellow: '黄色',
  green: '绿色',
  pink: '粉色',
  purple: '紫色',
  cyan: '青色',
  orange: '橙色',
}

export interface BookmarkGroup {
  id: string
  name: string
  color: TabGroupColor
  hiddenInMenu: boolean
  order: number
  source?: 'local' | 'chrome'
  chromeNodeId?: string
}

export interface Bookmark {
  id: string
  groupId: string
  title: string
  url: string
  note?: string
  hiddenInMenu: boolean
  order: number
  createdAt: number
  updatedAt: number
  source?: 'local' | 'chrome'
  chromeNodeId?: string
}

export interface TabGroupUrl {
  url: string
  title?: string
  order: number
}

export interface TabGroupSnapshot {
  id: string
  name: string
  color: TabGroupColor
  pinned: boolean
  urls: TabGroupUrl[]
  lastActiveAt: number
  chromeGroupId?: number
}

export interface PendingPersistGroup {
  tempId: string
  name: string
  color: TabGroupColor
  urls: TabGroupUrl[]
  chromeGroupId?: number
}

export interface PendingPersistPrompt {
  sessionId: string
  groups: PendingPersistGroup[]
  createdAt: number
  dismissed: boolean
}

export type RestoreWindowMode = 'same-window' | 'new-window-per-group'

export interface UserSettings {
  openSidePanelByDefault: boolean
  openRestoreTabOnStartup: boolean
  restoreWindowMode: RestoreWindowMode
  chromeSyncMode: 'merge' | 'overwrite'
  promptOnBrowserClose: boolean
  pushToChromeBookmarkBar: boolean
}

export interface AppData {
  bookmarkGroups: BookmarkGroup[]
  bookmarks: Bookmark[]
  tabGroupSnapshots: TabGroupSnapshot[]
  pendingPersistPrompt: PendingPersistPrompt | null
  settings: UserSettings
}

export interface BookmarkExportBundle {
  version: '1.0'
  type: 'bookmarks-only'
  exportedAt: number
  bookmarkGroups: BookmarkGroup[]
  bookmarks: Bookmark[]
}

export interface ActiveTabGroup {
  chromeGroupId: number
  name: string
  color: TabGroupColor
  tabCount: number
  urls: TabGroupUrl[]
  snapshotId?: string
  pinned: boolean
}

export type MessageType =
  | { type: 'GET_APP_DATA' }
  | { type: 'SAVE_APP_DATA'; payload: Partial<AppData> }
  | { type: 'GET_ACTIVE_TAB_GROUPS' }
  | { type: 'CREATE_GROUP_FROM_TABS'; payload: { name: string; color: TabGroupColor; tabIds: number[] } }
  | { type: 'TOGGLE_GROUP_PIN'; payload: { chromeGroupId: number; pinned: boolean } }
  | { type: 'SYNC_CHROME_BOOKMARKS'; payload: { mode: 'merge' | 'overwrite' } }
  | { type: 'RESTORE_GROUPS'; payload: { snapshotIds: string[]; windowMode?: RestoreWindowMode } }
  | { type: 'PERSIST_PENDING_GROUPS'; payload: { tempIds: string[] } }
  | { type: 'DISMISS_PENDING_PROMPT' }
  | { type: 'DELETE_SNAPSHOT'; payload: { snapshotId: string } }
  | { type: 'OPEN_URL'; payload: { url: string; active?: boolean } }

export const DEFAULT_SETTINGS: UserSettings = {
  openSidePanelByDefault: false,
  openRestoreTabOnStartup: true,
  restoreWindowMode: 'same-window',
  chromeSyncMode: 'merge',
  promptOnBrowserClose: true,
  pushToChromeBookmarkBar: true,
}

export const DEFAULT_APP_DATA: AppData = {
  bookmarkGroups: [],
  bookmarks: [],
  tabGroupSnapshots: [],
  pendingPersistPrompt: null,
  settings: DEFAULT_SETTINGS,
}
