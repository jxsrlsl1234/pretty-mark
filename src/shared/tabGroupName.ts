import type { TabGroupSnapshot } from './types'

export function normalizeTabGroupName(name: string): string {
  return (name || '未命名分组').trim().toLowerCase()
}

export function mergeTabGroupSnapshots(
  primary: TabGroupSnapshot,
  secondary: TabGroupSnapshot,
): TabGroupSnapshot {
  const urlMap = new Map<string, (typeof primary.urls)[number]>()
  for (const item of [...primary.urls, ...secondary.urls]) {
    urlMap.set(item.url, item)
  }

  return {
    ...primary,
    name: primary.name || secondary.name,
    color: primary.color || secondary.color,
    pinned: primary.pinned || secondary.pinned,
    chromeGroupId: primary.chromeGroupId ?? secondary.chromeGroupId,
    lastActiveAt: Math.max(primary.lastActiveAt ?? 0, secondary.lastActiveAt ?? 0),
    urls: Array.from(urlMap.values()).map((item, index) => ({ ...item, order: index })),
  }
}

export function dedupeTabGroupSnapshotsByName(snapshots: TabGroupSnapshot[]): TabGroupSnapshot[] {
  const pinnedByName = new Map<string, TabGroupSnapshot>()
  const rest: TabGroupSnapshot[] = []

  for (const snapshot of snapshots) {
    if (!snapshot.pinned) {
      rest.push(snapshot)
      continue
    }

    const key = normalizeTabGroupName(snapshot.name)
    const existing = pinnedByName.get(key)
    if (!existing) {
      pinnedByName.set(key, snapshot)
      continue
    }

    const merged = mergeTabGroupSnapshots(
      (existing.lastActiveAt ?? 0) >= (snapshot.lastActiveAt ?? 0) ? existing : snapshot,
      (existing.lastActiveAt ?? 0) >= (snapshot.lastActiveAt ?? 0) ? snapshot : existing,
    )
    pinnedByName.set(key, merged)
  }

  return [...pinnedByName.values(), ...rest]
}

export function findPinnedSnapshotByName(
  snapshots: TabGroupSnapshot[],
  name: string,
): TabGroupSnapshot | undefined {
  const key = normalizeTabGroupName(name)
  return snapshots.find(
    (snapshot) => snapshot.pinned && normalizeTabGroupName(snapshot.name) === key,
  )
}
