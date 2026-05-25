import { useState } from 'react'
import type { AppData } from '../shared/types'
import { sendMessage } from '../shared/messaging'
import { ColorDot } from './ColorDot'

interface ClosePromptBannerProps {
  data: AppData
  onRefresh: () => void
}

export function ClosePromptBanner({ data, onRefresh }: ClosePromptBannerProps) {
  const prompt = data.pendingPersistPrompt
  const [selected, setSelected] = useState<Set<string>>(new Set())
  const [saving, setSaving] = useState(false)

  if (!prompt || prompt.groups.length === 0) return null

  const toggle = (tempId: string) => {
    setSelected((prev) => {
      const next = new Set(prev)
      if (next.has(tempId)) next.delete(tempId)
      else next.add(tempId)
      return next
    })
  }

  const saveSelected = async () => {
    if (selected.size === 0) return
    setSaving(true)
    try {
      await sendMessage({ type: 'PERSIST_PENDING_GROUPS', payload: { tempIds: Array.from(selected) } })
      setSelected(new Set())
      onRefresh()
    } finally {
      setSaving(false)
    }
  }

  const dismiss = async () => {
    await sendMessage({ type: 'DISMISS_PENDING_PROMPT' })
    onRefresh()
  }

  return (
    <div className="prompt-banner">
      <h4>上次关闭时有未持久化的分组，是否保存？</h4>
      {prompt.groups.map((group) => (
        <label key={group.tempId} className="prompt-item checkbox-label">
          <input
            type="checkbox"
            checked={selected.has(group.tempId)}
            onChange={() => toggle(group.tempId)}
          />
          <ColorDot color={group.color} />
          <span>
            {group.name} · {group.urls.length} 个标签页
          </span>
        </label>
      ))}
      <div className="toolbar" style={{ marginBottom: 0, marginTop: 10 }}>
        <button
          className="btn btn-primary btn-sm"
          type="button"
          disabled={selected.size === 0 || saving}
          onClick={() => void saveSelected()}
        >
          {saving ? '保存中...' : `保存选中 (${selected.size})`}
        </button>
        <button className="btn btn-sm" type="button" onClick={() => void dismiss()}>
          忽略
        </button>
      </div>
    </div>
  )
}
