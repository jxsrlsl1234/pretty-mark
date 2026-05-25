import type { TabGroupColor } from './types'

export const COLOR_VALUES: Record<
  TabGroupColor,
  { bg: string; text: string; border: string; dot: string }
> = {
  grey: { bg: '#f3f4f6', text: '#374151', border: '#9ca3af', dot: '#9ca3af' },
  blue: { bg: '#dbeafe', text: '#1d4ed8', border: '#3b82f6', dot: '#3b82f6' },
  red: { bg: '#fee2e2', text: '#b91c1c', border: '#ef4444', dot: '#ef4444' },
  yellow: { bg: '#fef9c3', text: '#a16207', border: '#eab308', dot: '#eab308' },
  green: { bg: '#dcfce7', text: '#15803d', border: '#22c55e', dot: '#22c55e' },
  pink: { bg: '#fce7f3', text: '#be185d', border: '#ec4899', dot: '#ec4899' },
  purple: { bg: '#f3e8ff', text: '#7e22ce', border: '#a855f7', dot: '#a855f7' },
  cyan: { bg: '#cffafe', text: '#0e7490', border: '#06b6d4', dot: '#06b6d4' },
  orange: { bg: '#ffedd5', text: '#c2410c', border: '#f97316', dot: '#f97316' },
}
