import type { AppData, Bookmark, BookmarkGroup } from './types'
import { getAppData, saveAppData } from './storage'

const SYSTEM_BAR_TITLES = new Set(['Bookmarks Bar', '书签栏'])

async function getBookmarksBarNode(): Promise<chrome.bookmarks.BookmarkTreeNode | null> {
  const tree = await chrome.bookmarks.getTree()
  const root = tree[0]
  return root.children?.find((node) => SYSTEM_BAR_TITLES.has(node.title ?? '')) ?? null
}

async function listFolderChildren(folderId: string): Promise<chrome.bookmarks.BookmarkTreeNode[]> {
  const nodes = await chrome.bookmarks.getChildren(folderId)
  return nodes
}

export async function pushGroupsToChromeBookmarkBar(data?: AppData): Promise<AppData> {
  const appData = data ?? (await getAppData())
  if (!appData.settings.pushToChromeBookmarkBar) return appData

  const bar = await getBookmarksBarNode()
  if (!bar?.id) return appData

  const updatedGroups: BookmarkGroup[] = [...appData.bookmarkGroups]
  const updatedBookmarks: Bookmark[] = [...appData.bookmarks]
  const visibleGroups = updatedGroups
    .filter((group) => !group.hiddenInMenu)
    .sort((a, b) => a.order - b.order)

  for (const group of visibleGroups) {
    let folderId = group.chromeNodeId

    if (folderId) {
      try {
        await chrome.bookmarks.update(folderId, { title: group.name })
      } catch {
        folderId = undefined
      }
    }

    if (!folderId) {
      const created = await chrome.bookmarks.create({
        parentId: bar.id,
        title: group.name,
      })
      folderId = created.id
      const index = updatedGroups.findIndex((item) => item.id === group.id)
      if (index >= 0) {
        updatedGroups[index] = {
          ...updatedGroups[index],
          chromeNodeId: folderId,
          source: 'chrome',
        }
      }
    }

    const groupBookmarks = updatedBookmarks
      .filter((bookmark) => bookmark.groupId === group.id && !bookmark.hiddenInMenu)
      .sort((a, b) => a.order - b.order)

    const existingChildren = await listFolderChildren(folderId)
    const existingLinks = existingChildren.filter((node) => node.url)
    const touchedBookmarkIds = new Set<string>()

    for (const bookmark of groupBookmarks) {
      let nodeId = bookmark.chromeNodeId
      if (nodeId) {
        try {
          await chrome.bookmarks.update(nodeId, {
            title: bookmark.title,
            url: bookmark.url,
          })
          touchedBookmarkIds.add(nodeId)
          continue
        } catch {
          nodeId = undefined
        }
      }

      const matched = existingLinks.find(
        (node) => node.url === bookmark.url && !touchedBookmarkIds.has(node.id),
      )
      if (matched) {
        await chrome.bookmarks.update(matched.id, { title: bookmark.title, url: bookmark.url })
        touchedBookmarkIds.add(matched.id)
        const bookmarkIndex = updatedBookmarks.findIndex((item) => item.id === bookmark.id)
        if (bookmarkIndex >= 0) {
          updatedBookmarks[bookmarkIndex] = {
            ...updatedBookmarks[bookmarkIndex],
            chromeNodeId: matched.id,
            source: 'chrome',
          }
        }
        continue
      }

      const created = await chrome.bookmarks.create({
        parentId: folderId,
        title: bookmark.title,
        url: bookmark.url,
      })
      touchedBookmarkIds.add(created.id)
      const bookmarkIndex = updatedBookmarks.findIndex((item) => item.id === bookmark.id)
      if (bookmarkIndex >= 0) {
        updatedBookmarks[bookmarkIndex] = {
          ...updatedBookmarks[bookmarkIndex],
          chromeNodeId: created.id,
          source: 'chrome',
        }
      }
    }
  }

  return saveAppData({
    bookmarkGroups: updatedGroups,
    bookmarks: updatedBookmarks,
  })
}
