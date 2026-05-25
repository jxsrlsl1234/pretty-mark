import { TAB_GROUP_COLORS, COLOR_LABELS, type TabGroupColor } from '../shared/types'

interface ColorPickerProps {
  value: TabGroupColor
  onChange: (color: TabGroupColor) => void
}

export function ColorPicker({ value, onChange }: ColorPickerProps) {
  return (
    <div className="color-picker">
      {TAB_GROUP_COLORS.map((color) => (
        <button
          key={color}
          type="button"
          className={`color-option color-${color} ${value === color ? 'selected' : ''}`}
          title={COLOR_LABELS[color]}
          onClick={() => onChange(color)}
        />
      ))}
    </div>
  )
}
