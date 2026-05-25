export interface SiteBookmarkGroup<T extends { title: string; url: string }> {
  siteKey: string
  siteLabel: string
  faviconUrl: string
  bookmarks: T[]
}

export function getSiteKey(url: string): string {
  try {
    return new URL(url).hostname.replace(/^www\./i, '').toLowerCase()
  } catch {
    return '未知站点'
  }
}

export function getFaviconUrl(url: string): string {
  try {
    const site = new URL(url)
    return `https://www.google.com/s2/favicons?domain=${encodeURIComponent(site.hostname)}&sz=16`
  } catch {
    return 'data:image/svg+xml,<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 16 16"><rect width="16" height="16" rx="3" fill="%23dadce0"/></svg>'
  }
}

export function groupBookmarksBySite<T extends { title: string; url: string }>(
  bookmarks: T[],
): SiteBookmarkGroup<T>[] {
  const map = new Map<string, SiteBookmarkGroup<T>>()

  for (const bookmark of bookmarks) {
    const siteKey = getSiteKey(bookmark.url)
    const existing = map.get(siteKey)
    if (existing) {
      existing.bookmarks.push(bookmark)
      continue
    }

    map.set(siteKey, {
      siteKey,
      siteLabel: siteKey,
      faviconUrl: getFaviconUrl(bookmark.url),
      bookmarks: [bookmark],
    })
  }

  return Array.from(map.values())
}
