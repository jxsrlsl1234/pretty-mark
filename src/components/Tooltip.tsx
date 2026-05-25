import type { ReactElement } from 'react'

interface TooltipProps {
  text: string
  children: ReactElement
}

export function Tooltip({ text, children }: TooltipProps) {
  return (
    <span className="pm-tooltip-wrap">
      {children}
      <span className="pm-tooltip" role="tooltip">
        {text}
      </span>
    </span>
  )
}

export const GROUP_TOOLTIPS = {
  badgeActive: '当前窗口：此分组正在浏览器中打开',
  badgePinned: '已持久化：已保存到本地，关闭浏览器后仍可恢复',
  pin: '持久化：保存此分组，关闭浏览器后可在列表中恢复',
  unpin: '取消持久化：从持久化库移除，当前窗口中的分组不受影响',
  restore: '恢复分组：重新打开此分组中保存的所有页面',
  delete: '删除持久化：从持久化库永久删除，不影响当前已打开的分组',
  createGroup: '将当前窗口的标签页合并为一个新分组',
} as const

export const BOOKMARK_TOOLTIPS = {
  hideGroup: '隐藏分组：仅在扩展菜单中隐藏，数据仍保留',
  editGroup: '编辑分组：修改名称和颜色',
  deleteGroup: '删除分组：删除该分组及其中全部书签',
  addBookmark: '添加书签：向该分组添加新链接',
  editBookmark: '编辑书签：修改标题、URL 和所属分组',
  deleteBookmark: '删除书签：从分组中移除此链接',
  openBookmark: '打开链接：在新标签页中打开',
  syncChrome: '从 Chrome 同步：读取浏览器原生书签',
  export: '导出书签：保存为 JSON 文件',
  import: '导入书签：从 JSON 文件恢复书签',
  unhideGroup: '取消隐藏：在扩展菜单中重新显示该分组',
  reorderGroup: '拖拽排序：按住并拖动以调整分组顺序',
} as const
