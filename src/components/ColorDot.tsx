import type { TabGroupColor } from '../shared/types'
import { COLOR_LABELS } from '../shared/types'

interface ColorDotProps {
  color: TabGroupColor
  className?: string
}

export function ColorDot({ color, className = '' }: ColorDotProps) {
  return <span className={`color-dot color-${color} ${className}`} title={COLOR_LABELS[color]} />
}

interface ColorBarProps {
  color: TabGroupColor
}

export function ColorBar({ color }: ColorBarProps) {
  return <span className={`color-bar color-${color}`} />
}
