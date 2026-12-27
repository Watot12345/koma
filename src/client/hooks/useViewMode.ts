import { useCallback, useState } from 'react';

export type ViewMode = 'grid' | 'compact' | 'list';

const VIEW_MODE_STORAGE_KEY = 'koma-view-mode';

function isValidViewMode(value: string | null): value is ViewMode {
  return value === 'grid' || value === 'compact' || value === 'list';
}

function readStoredViewMode(): ViewMode {
  try {
    const stored = localStorage.getItem(VIEW_MODE_STORAGE_KEY);
    return isValidViewMode(stored) ? stored : 'grid';
  } catch {
    return 'grid';
  }
}

export function useViewMode(): [ViewMode, (mode: ViewMode) => void] {
  const [viewMode, setViewModeState] = useState<ViewMode>(readStoredViewMode);

  const setViewMode = useCallback((mode: ViewMode) => {
    setViewModeState(mode);
    try {
      localStorage.setItem(VIEW_MODE_STORAGE_KEY, mode);
    } catch {
      // Ignore storage errors (private mode / quota)
    }
  }, []);

  return [viewMode, setViewMode];
}
