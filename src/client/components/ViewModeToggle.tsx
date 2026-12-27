import type { ViewMode } from '../hooks/useViewMode';

export interface ViewModeToggleProps {
  value: ViewMode;
  onChange: (mode: ViewMode) => void;
}

const VIEW_MODE_OPTIONS: readonly { value: ViewMode; label: string }[] = [
  { value: 'grid', label: 'Grid' },
  { value: 'compact', label: 'Compact' },
  { value: 'list', label: 'List' },
];

export function ViewModeToggle({ value, onChange }: ViewModeToggleProps) {
  return (
    <div className="view-toggle" role="group" aria-label="View layout">
      {VIEW_MODE_OPTIONS.map((option) => (
        <button
          key={option.value}
          type="button"
          className="view-toggle__btn"
          aria-pressed={value === option.value}
          onClick={() => onChange(option.value)}
        >
          {option.label}
        </button>
      ))}
    </div>
  );
}
