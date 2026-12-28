import { useCallback, useState } from 'react';

export const INCOGNITO_STORAGE_KEY = 'koma-incognito-mode';

export function readIncognitoMode(): boolean {
  try {
    return localStorage.getItem(INCOGNITO_STORAGE_KEY) === 'true';
  } catch {
    return false;
  }
}

export function useIncognito(): [boolean, (next: boolean) => void] {
  const [incognito, setIncognitoState] = useState<boolean>(readIncognitoMode);

  const setIncognito = useCallback((next: boolean) => {
    setIncognitoState(next);
    try {
      localStorage.setItem(INCOGNITO_STORAGE_KEY, String(next));
    } catch {
      // Ignore storage errors (private mode / quota)
    }
  }, []);

  return [incognito, setIncognito];
}
