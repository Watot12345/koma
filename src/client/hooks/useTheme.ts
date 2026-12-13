import { useCallback, useEffect, useState } from 'react';

export type ThemePreference = 'system' | 'light' | 'dark';

export interface UseThemeResult {
  theme: ThemePreference;
  setTheme: (next: ThemePreference) => void;
}

const STORAGE_KEY = 'color-scheme';

function parseStoredTheme(value: string | null): ThemePreference {
  if (value === 'light' || value === 'dark') {
    return value;
  }
  return 'system';
}

function readStoredTheme(): ThemePreference {
  try {
    return parseStoredTheme(localStorage.getItem(STORAGE_KEY));
  } catch {
    return 'system';
  }
}

function applyColorSchemeMeta(theme: ThemePreference): void {
  const content = theme === 'system' ? 'light dark' : theme;
  let meta = document.querySelector<HTMLMetaElement>(
    'meta[name="color-scheme"]',
  );
  if (!meta) {
    meta = document.createElement('meta');
    meta.name = 'color-scheme';
    document.head.appendChild(meta);
  }
  meta.content = content;
}

export function useTheme(): UseThemeResult {
  const [theme, setThemeState] = useState<ThemePreference>(readStoredTheme);

  useEffect(() => {
    applyColorSchemeMeta(theme);
  }, [theme]);

  useEffect(() => {
    const handleStorage = (event: StorageEvent) => {
      if (event.key === STORAGE_KEY) {
        setThemeState(parseStoredTheme(event.newValue));
      } else if (event.key === null) {
        setThemeState('system');
      }
    };

    window.addEventListener('storage', handleStorage);
    return () => {
      window.removeEventListener('storage', handleStorage);
    };
  }, []);

  const setTheme = useCallback((next: ThemePreference) => {
    setThemeState(next);
    applyColorSchemeMeta(next);
    try {
      if (next === 'system') {
        localStorage.removeItem(STORAGE_KEY);
      } else {
        localStorage.setItem(STORAGE_KEY, next);
      }
    } catch {
      // Ignore storage failures (e.g. private browsing / quota errors)
    }
  }, []);

  return { theme, setTheme };
}
