import '@testing-library/jest-dom/vitest';
import { act, cleanup, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useTheme } from '../../../src/client/hooks/useTheme';

function getColorSchemeMeta(): HTMLMetaElement | null {
  return document.querySelector<HTMLMetaElement>('meta[name="color-scheme"]');
}

beforeEach(() => {
  localStorage.clear();
  document.head.innerHTML = '<meta name="color-scheme" content="light dark" />';
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe('useTheme', () => {
  it('defaults to "system" with meta content "light dark" when nothing is stored', () => {
    const { result } = renderHook(() => useTheme());

    expect(result.current.theme).toBe('system');
    expect(localStorage.getItem('color-scheme')).toBeNull();
    expect(getColorSchemeMeta()?.content).toBe('light dark');
  });

  it('reads initial theme from localStorage when valid', () => {
    localStorage.setItem('color-scheme', 'dark');

    const { result } = renderHook(() => useTheme());

    expect(result.current.theme).toBe('dark');
    expect(getColorSchemeMeta()?.content).toBe('dark');
  });

  it('persists "dark" and "light" to localStorage and updates meta tag', () => {
    const { result } = renderHook(() => useTheme());

    act(() => {
      result.current.setTheme('dark');
    });

    expect(result.current.theme).toBe('dark');
    expect(localStorage.getItem('color-scheme')).toBe('dark');
    expect(getColorSchemeMeta()?.content).toBe('dark');

    act(() => {
      result.current.setTheme('light');
    });

    expect(result.current.theme).toBe('light');
    expect(localStorage.getItem('color-scheme')).toBe('light');
    expect(getColorSchemeMeta()?.content).toBe('light');
  });

  it('removes localStorage key and sets meta to "light dark" when set to "system"', () => {
    localStorage.setItem('color-scheme', 'dark');
    const { result } = renderHook(() => useTheme());

    act(() => {
      result.current.setTheme('system');
    });

    expect(result.current.theme).toBe('system');
    expect(localStorage.getItem('color-scheme')).toBeNull();
    expect(getColorSchemeMeta()?.content).toBe('light dark');
  });

  it('syncs theme across tabs when window storage event fires', () => {
    const { result } = renderHook(() => useTheme());

    act(() => {
      window.dispatchEvent(
        new StorageEvent('storage', {
          key: 'color-scheme',
          newValue: 'dark',
        }),
      );
    });

    expect(result.current.theme).toBe('dark');
    expect(getColorSchemeMeta()?.content).toBe('dark');

    act(() => {
      window.dispatchEvent(
        new StorageEvent('storage', {
          key: 'color-scheme',
          newValue: null,
        }),
      );
    });

    expect(result.current.theme).toBe('system');
    expect(getColorSchemeMeta()?.content).toBe('light dark');
  });

  it('handles localStorage errors gracefully without throwing', () => {
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new Error('SecurityError');
    });
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('QuotaExceededError');
    });

    const { result } = renderHook(() => useTheme());
    expect(result.current.theme).toBe('system');

    act(() => {
      result.current.setTheme('dark');
    });

    expect(result.current.theme).toBe('dark');
    expect(getColorSchemeMeta()?.content).toBe('dark');
  });
});
